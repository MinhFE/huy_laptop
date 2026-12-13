import { createHash,randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { access,readFile,writeFile,mkdir,mkdtemp,unlink,rmdir,realpath } from 'node:fs/promises';
import { resolve,join,dirname,relative,isAbsolute } from 'node:path';
import { Pool } from 'pg';
import { z } from 'zod';

const identifier=s=>'"'+s.replaceAll('"','""')+'"';
export const generatedDatabaseName=()=>'huy_restore_'+randomUUID().replaceAll('-','');
export function assertDisposable(name,source){if(!/^huy_restore_[a-f0-9]{32}$/.test(name)||name===source)throw new Error('Unsafe restore target');}
export function connectionSettings(config){
 let u;try{u=new URL(config.DATABASE_URL);}catch{throw new Error('Missing or invalid DATABASE_URL');}
 if(!['postgres:','postgresql:'].includes(u.protocol)||!['localhost','127.0.0.1','[::1]'].includes(u.hostname)||u.search||u.hash)throw new Error('Only an explicit local PostgreSQL URL is supported');
 const database=decodeURIComponent(u.pathname.slice(1)),user=decodeURIComponent(u.username),password=u.password?decodeURIComponent(u.password):config.PGPASSWORD??'';
 if(!database||!user||database.includes('/')||!/^\d+$/.test(u.port||'5432'))throw new Error('Explicit database and user required');
 const host=u.hostname.replace(/^\[|\]$/g,''),port=u.port||'5432';
 return {database,args:['--no-password'],pool:{host,port:Number(port),user,password,database,connectionTimeoutMillis:5000,statement_timeout:30000},
  env:{PGHOST:host,PGPORT:port,PGUSER:user,PGPASSWORD:password,PGDATABASE:database,PGCONNECT_TIMEOUT:'5'}};
}
export const digestRows=rows=>{const hash=createHash('sha256');for(const row of rows)hash.update(row).update('\n');return hash.digest('hex');};
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const inventorySchema=z.object({
 tables:z.array(z.object({schema:z.string(),name:z.string(),count:z.number().int().nonnegative(),sha256:hash}).strict()),
 schema:z.array(z.object({kind:z.string(),name:z.string(),definition:z.string()}).strict()),
 sequences:z.array(z.object({schema:z.string(),name:z.string(),lastValue:z.string().regex(/^-?\d+$/),isCalled:z.boolean(),table:z.string().nullable(),column:z.string().nullable()}).strict()),
}).strict();
const manifestSchema=z.object({format:z.literal(1),archive:z.literal('database.dump'),archiveSha256:hash,bytes:z.number().int().positive(),inventory:inventorySchema,
 createdAt:z.iso.datetime().optional(),sourceDatabase:z.string().optional(),serverVersion:z.string().optional(),toolVersion:z.string().optional()}).strict();
export const validateManifest=value=>manifestSchema.parse(value);

export async function postgresTools(config={}){
 const directory=config.PG_BIN??(process.platform==='win32'?'C:/Program Files/PostgreSQL/18/bin':'');
 const executable=name=>directory?join(directory,name+(process.platform==='win32'?'.exe':'')):name;
 if(directory)for(const name of ['pg_dump','pg_restore'])await access(executable(name));
 return {dump:executable('pg_dump'),restore:executable('pg_restore')};
}
export function runTool(executable,args,env,cwd,{timeoutMs=120000,spawnProcess=spawn}={}){
 return new Promise((resolveRun,reject)=>{
  const childEnv={...process.env,...env,PGOPTIONS:'',PGSSLMODE:'prefer'};
  delete childEnv.PGSERVICE;delete childEnv.PGSERVICEFILE;
  const child=spawnProcess(executable,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],env:childEnv,cwd});
  let output='',settled=false,timedOut=false;const fail=()=>{if(!settled){settled=true;reject(new Error('PostgreSQL tool failed; no credentials or raw stderr were logged'));}};
  // Wait for close even after termination so restore cleanup cannot race the child.
  const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL');},timeoutMs);
  child.stdout.on('data',chunk=>{if(output.length<4096)output+=chunk.toString();});
  child.stderr.on('data',()=>{}); // Raw database errors may include private identifiers or rows.
  child.on('error',()=>{clearTimeout(timer);fail();});
  child.on('close',code=>{clearTimeout(timer);if(settled)return;if(code!==0||timedOut)fail();else{settled=true;resolveRun(output.trim());}});
 });
}
export async function inventory(client){
 const tables=(await client.query("SELECT n.nspname AS schema,c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind IN ('r','p') AND n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname NOT LIKE 'pg_toast%' ORDER BY n.nspname,c.relname")).rows;
 const rows=[];
 for(const table of tables){
  const records=(await client.query(`SELECT row_to_json(t)::text AS row FROM ${identifier(table.schema)}.${identifier(table.name)} t ORDER BY row_to_json(t)::text COLLATE "C"`)).rows;
  rows.push({...table,count:records.length,sha256:digestRows(records.map(r=>r.row))});
 }
 const schema=[];
 const columns=(await client.query("SELECT table_schema,table_name,column_name,ordinal_position,data_type,udt_name,is_nullable,column_default FROM information_schema.columns WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema,table_name,ordinal_position")).rows;
 for(const column of columns)schema.push({kind:'column',name:`${column.table_schema}.${column.table_name}.${column.column_name}`,definition:JSON.stringify(column)});
 const constraints=(await client.query("SELECT n.nspname||'.'||c.relname||'.'||k.conname AS name,pg_get_constraintdef(k.oid) AS definition FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname NOT IN ('pg_catalog','information_schema') ORDER BY 1")).rows;
 for(const item of constraints)schema.push({kind:'constraint',...item});
 const indexes=(await client.query("SELECT schemaname||'.'||indexname AS name,indexdef AS definition FROM pg_indexes WHERE schemaname NOT IN ('pg_catalog','information_schema') ORDER BY 1")).rows;
 for(const item of indexes)schema.push({kind:'index',...item});
 const extensions=(await client.query('SELECT extname AS name,extversion AS definition FROM pg_extension ORDER BY extname')).rows;
 for(const item of extensions)schema.push({kind:'extension',...item});
 const sequenceRows=(await client.query("SELECT n.nspname AS schema,s.relname AS name,tn.nspname||'.'||t.relname AS table,a.attname AS column FROM pg_class s JOIN pg_namespace n ON n.oid=s.relnamespace LEFT JOIN pg_depend d ON d.objid=s.oid AND d.classid='pg_class'::regclass AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i') LEFT JOIN pg_class t ON t.oid=d.refobjid LEFT JOIN pg_namespace tn ON tn.oid=t.relnamespace LEFT JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=d.refobjsubid WHERE s.relkind='S' AND n.nspname NOT IN ('pg_catalog','information_schema') ORDER BY n.nspname,s.relname")).rows;
 const sequences=[];for(const item of sequenceRows){const value=(await client.query(`SELECT last_value::text AS "lastValue",is_called AS "isCalled" FROM ${identifier(item.schema)}.${identifier(item.name)}`)).rows[0];sequences.push({...item,...value});}
 return {tables:rows,schema,sequences};
}
function equal(a,b){return JSON.stringify(a)===JSON.stringify(b);}
export async function verifyInventory(client,expected){
 const actual=await inventory(client);
 if(!equal(actual.tables,expected.tables)||!equal(actual.schema,expected.schema))throw new Error('Restored tables/schema differ from backup snapshot');
 if(!equal(actual.sequences.map(({lastValue,isCalled,...s})=>s),expected.sequences.map(({lastValue,isCalled,...s})=>s)))throw new Error('Restored sequences differ');
 // Sequences are not MVCC objects: concurrent source inserts may advance their dump values.
 // Require a restored sequence to be at least as advanced as the pre-dump value.
 for(let i=0;i<actual.sequences.length;i++){
  const a=actual.sequences[i],e=expected.sequences[i];
  if(BigInt(a.lastValue)<BigInt(e.lastValue)||(a.lastValue===e.lastValue&&e.isCalled&&!a.isCalled))throw new Error('Restored sequence moved backwards');
  const metadata=(await client.query(`SELECT q.seqincrement::text AS increment,q.seqmin::text AS minimum,q.seqmax::text AS maximum,q.seqcycle AS cycle,
   tn.nspname AS schema,t.relname AS table,at.attname AS column FROM pg_sequence q
   LEFT JOIN pg_depend d ON d.objid=q.seqrelid AND d.classid='pg_class'::regclass AND d.refclassid='pg_class'::regclass AND d.deptype IN ('a','i')
   LEFT JOIN pg_class t ON t.oid=d.refobjid LEFT JOIN pg_namespace tn ON tn.oid=t.relnamespace
   LEFT JOIN pg_attribute at ON at.attrelid=t.oid AND at.attnum=d.refobjsubid WHERE q.seqrelid=$1::regclass`,[identifier(a.schema)+'.'+identifier(a.name)])).rows[0];
  const step=BigInt(metadata.increment),next=BigInt(a.lastValue)+(a.isCalled?step:0n);
  if(metadata.cycle||next<BigInt(metadata.minimum)||next>BigInt(metadata.maximum))throw new Error('Restored sequence cannot safely generate IDs');
  if(metadata.table&&metadata.column){
   const boundary=(await client.query(`SELECT ${step>0n?'max':'min'}(${identifier(metadata.column)})::text AS value FROM ${identifier(metadata.schema)}.${identifier(metadata.table)}`)).rows[0].value;
   if(boundary!==null&&(step>0n?next<=BigInt(boundary):next>=BigInt(boundary)))throw new Error('Restored sequence is behind existing IDs');
  }
 }
 return actual;
}
async function containedFile(root,path){
 const [base,target]=await Promise.all([realpath(root),realpath(path)]),rel=relative(base,target);
 if(!rel||rel.startsWith('..')||isAbsolute(rel))throw new Error('Backup path must stay inside the configured backup directory');return target;
}
export async function createBackup({root,settings,tools}){
 await mkdir(root,{recursive:true});const directory=join(root,'backup-'+new Date().toISOString().replaceAll(':','-')+'-'+randomUUID().slice(0,8));await mkdir(directory);
 const archive=join(directory,'database.dump'),pool=new Pool(settings.pool),client=await pool.connect();
 try{
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await client.query("SET LOCAL TIME ZONE 'UTC'");
  const snapshot=(await client.query('SELECT pg_export_snapshot() AS id')).rows[0].id;
  const saved=await inventory(client),version=(await client.query('SHOW server_version')).rows[0].server_version;
  const toolVersion=await runTool(tools.dump,['--version'],settings.env);
  // Windows libpq tools do not reliably decode non-ASCII command-line file paths.
  // Use the Unicode-capable process working directory and a fixed ASCII filename.
  await runTool(tools.dump,[...settings.args,'--format=custom','--no-owner','--no-privileges','--no-tablespaces','--snapshot='+snapshot,'--file=database.dump'],settings.env,resolve(directory));
  await client.query('COMMIT');const bytes=await readFile(archive);
  const manifest={format:1,archive:'database.dump',archiveSha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,inventory:saved,createdAt:new Date().toISOString(),sourceDatabase:settings.database,serverVersion:version,toolVersion};
  validateManifest(manifest);const path=join(directory,'manifest.json');await writeFile(path,JSON.stringify(manifest,null,2)+'\n',{flag:'wx'});
  return {manifestPath:path,bytes:manifest.bytes,archiveSha256:manifest.archiveSha256,tables:saved.tables.length};
 }catch(error){try{await client.query('ROLLBACK');}catch{}throw error;}finally{client.release();await pool.end();}
}
export async function verifyBackup({root,manifestPath,settings,tools,run=runTool}){
 const path=await containedFile(root,manifestPath),manifest=validateManifest(JSON.parse(await readFile(path,'utf8')));
 const archive=await containedFile(root,resolve(dirname(path),manifest.archive));
 const bytes=await readFile(archive);if(bytes.length!==manifest.bytes||createHash('sha256').update(bytes).digest('hex')!==manifest.archiveSha256)throw new Error('Archive checksum or size mismatch');
 const target=generatedDatabaseName();assertDisposable(target,settings.database);
 // Restore a private fixed-name copy of the exact bytes we hashed. The source
 // pathname (including a symlink's real basename) is never reopened by pg_restore.
 const staged=await mkdtemp(join(resolve(root),'verify-'));
 const control=new Pool(settings.pool);let created=false,restored;const start=Date.now();
 try{
  await writeFile(join(staged,'database.dump'),bytes,{flag:'wx',mode:0o600});
  await control.query(`CREATE DATABASE ${identifier(target)} TEMPLATE template0`);created=true;
  await run(tools.restore,[...settings.args,'--exit-on-error','--no-owner','--no-privileges','--no-tablespaces','--dbname='+target,'database.dump'],{...settings.env,PGDATABASE:target},staged);
  const pool=new Pool({...settings.pool,database:target});try{
   const c=await pool.connect();try{await c.query('BEGIN READ ONLY');await c.query("SET LOCAL TIME ZONE 'UTC'");restored=await verifyInventory(c,manifest.inventory);await c.query('COMMIT');}finally{c.release();}
  }finally{await pool.end();}
 }finally{
  try{if(created){assertDisposable(target,settings.database);await control.query(`DROP DATABASE ${identifier(target)} WITH (FORCE)`);}}finally{
   try{await control.end();}finally{await unlink(join(staged,'database.dump')).catch(error=>{if(error.code!=='ENOENT')throw error;});await rmdir(staged);}
  }
 }
 const report={verified:true,archiveSha256:manifest.archiveSha256,bytes:manifest.bytes,tables:restored.tables,sequenceCount:restored.sequences.length,temporaryDatabaseRemoved:true,elapsedMs:Date.now()-start,checkedAt:new Date().toISOString()};
 await writeFile(join(dirname(path),'verification.json'),JSON.stringify(report,null,2)+'\n');return report;
}
