import { readFile,writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve,relative } from 'node:path';
import { parse } from 'dotenv';
import { connectionSettings,postgresTools,createBackup,verifyBackup } from './lib/database-backup.mjs';
const workspace=fileURLToPath(new URL('../',import.meta.url));
const root=resolve(workspace,'.runtime/backups');
try{
 const [action,input]=process.argv.slice(2);
 if(!['create','verify'].includes(action)||(action==='verify'&&!input))throw new Error('Use: node scripts/backup-database.mjs create | verify <manifest.json>');
 const config={...parse(await readFile(resolve(workspace,'apps/api/.env'),'utf8')),...process.env},settings=connectionSettings(config),tools=await postgresTools(config);
 if(action==='create'){
  const result=await createBackup({root,settings,tools});
  await writeFile(resolve(root,'latest.json'),JSON.stringify({manifestPath:relative(root,result.manifestPath)})+'\n');
  console.log(JSON.stringify({...result,manifestPath:relative(workspace,result.manifestPath)},null,2));
 }else{
  const report=await verifyBackup({root,manifestPath:resolve(workspace,input),settings,tools});
  console.log(JSON.stringify(report,null,2));
 }
}catch{console.error('Backup/recovery did not complete. Check local PostgreSQL connectivity, backup path and installed tools. No secret or raw database error was printed.');process.exitCode=1;}
