import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import { resolve,dirname,join } from 'node:path';
import { parse } from 'dotenv';
import { Pool } from 'pg';
import { connectionSettings,postgresTools,generatedDatabaseName,assertDisposable,createBackup,verifyBackup,runTool } from '../lib/database-backup.mjs';

const config={...parse(await fs.readFile('apps/api/.env','utf8')),...process.env};
const settings=connectionSettings(config),tools=await postgresTools(config),source=generatedDatabaseName();assertDisposable(source,settings.database);
const control=new Pool(settings.pool);let created=false,fixture;
try{
 await control.query(`CREATE DATABASE "${source}" TEMPLATE template0`);created=true;
 const fixtureSettings={...settings,database:source,pool:{...settings.pool,database:source},env:{...settings.env,PGDATABASE:source}};
 fixture=new Pool(fixtureSettings.pool);
 await fixture.query("CREATE TABLE sample(id bigserial PRIMARY KEY,document jsonb NOT NULL,picture bytea NOT NULL); INSERT INTO sample(document,picture) VALUES('{\"name\":\"Laptop kiểm tra\"}',decode('00ff12','hex')),('{\"name\":\"Máy thử\"}',decode('deadbeef','hex'));");
 const root=resolve('.runtime','backup-tests-'+randomUUID(),'Thư mục có dấu');
 const backup=await createBackup({root,settings:fixtureSettings,tools});
 await fixture.query("INSERT INTO sample(document,picture) VALUES('{}',decode('aabb','hex'))");
 const good=await verifyBackup({root,manifestPath:backup.manifestPath,settings:fixtureSettings,tools});
 assert.equal(good.tables.find(t=>t.name==='sample').count,2);assert.equal(good.temporaryDatabaseRemoved,true);
 assert.equal((await fixture.query('SELECT count(*)::int AS n FROM sample')).rows[0].n,3);
 const archive=join(dirname(backup.manifestPath),'database.dump'),original=await fs.readFile(archive);
 await fs.writeFile(archive,Buffer.concat([original,Buffer.from('tampered')]));
 await assert.rejects(()=>verifyBackup({root,manifestPath:backup.manifestPath,settings:fixtureSettings,tools}),/checksum|size/);
 await fs.writeFile(archive,original);
 const before=(await control.query("SELECT datname FROM pg_database WHERE datname LIKE 'huy_restore_%' ORDER BY datname")).rows;
 await assert.rejects(()=>verifyBackup({root,manifestPath:backup.manifestPath,settings:fixtureSettings,tools:{...tools,restore:process.execPath}}),/tool failed/);
 const after=(await control.query("SELECT datname FROM pg_database WHERE datname LIKE 'huy_restore_%' ORDER BY datname")).rows;
 assert.deepEqual(after,before);
 // Replace the original after checksum validation but before pg_restore starts.
 try{
  const isolated=await verifyBackup({root,manifestPath:backup.manifestPath,settings:fixtureSettings,tools,run:async(...args)=>{
   await fs.writeFile(archive,'replaced after verification');return runTool(...args);
  }});
  assert.equal(isolated.verified,true,'restore must use the exact bytes already checked');
 }finally{await fs.writeFile(archive,original);}
 // A serial value may lag manually inserted IDs even in an otherwise valid dump.
 await fixture.query("INSERT INTO sample(id,document,picture) VALUES(100,'{}',decode('bb','hex'))");
 const lagged=await createBackup({root,settings:fixtureSettings,tools});
 await assert.rejects(()=>verifyBackup({root,manifestPath:lagged.manifestPath,settings:fixtureSettings,tools}),/sequence.*IDs/);
 assert.deepEqual((await control.query("SELECT datname FROM pg_database WHERE datname LIKE 'huy_restore_%' ORDER BY datname")).rows,before);
 const manifest=JSON.parse(await fs.readFile(backup.manifestPath,'utf8'));manifest.archive='../outside.dump';await fs.writeFile(backup.manifestPath,JSON.stringify(manifest));
 await assert.rejects(()=>verifyBackup({root,manifestPath:backup.manifestPath,settings:fixtureSettings,tools}));
 console.log('PASS: Unicode Windows path, exported snapshot independent of later writes, row/media/sequence restoration, lagging sequence rejection, tamper rejection and failed-restore cleanup.');
}catch(error){console.error(error instanceof assert.AssertionError?error.message:'Backup PostgreSQL integration verification failed.');process.exitCode=1;}
finally{if(fixture)await fixture.end();try{if(created){assertDisposable(source,settings.database);await control.query(`DROP DATABASE "${source}"`);}}finally{await control.end();}}
