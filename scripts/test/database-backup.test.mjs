import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import { connectionSettings,generatedDatabaseName,assertDisposable,validateManifest,digestRows,runTool,verifyInventory } from '../lib/database-backup.mjs';

test('backup settings keep passwords in environment, reject remote targets and require an explicit database',()=>{
 const settings=connectionSettings({DATABASE_URL:'postgresql://postgres:p%40ss@127.0.0.1:5432/laptop'});
 assert.equal(settings.env.PGPASSWORD,'p@ss');assert.equal(settings.database,'laptop');
 assert.ok(!JSON.stringify(settings.args).includes('p@ss'));assert.ok(!JSON.stringify(settings.args).includes('p%40ss'));
 assert.throws(()=>connectionSettings({DATABASE_URL:'postgresql://user:secret@remote.example/laptop'}));
 assert.throws(()=>connectionSettings({DATABASE_URL:'postgresql://postgres@localhost/'}));
});

test('restore timeout waits for the child to exit before cleanup may run',async()=>{
 let closed=false;
 const fakeSpawn=()=>{const child=new EventEmitter();child.stdout=new EventEmitter();child.stderr=new EventEmitter();child.kill=()=>{setTimeout(()=>{closed=true;child.emit('close',1);},25);return true;};return child;};
 await assert.rejects(()=>runTool('unused',[],{},undefined,{timeoutMs:5,spawnProcess:fakeSpawn}));
 assert.equal(closed,true,'database cleanup must not race a still-running restore process');
});
test('restore names are generated and cleanup cannot target the source or an unrelated database',()=>{
 const target=generatedDatabaseName();assert.match(target,/^huy_restore_[a-f0-9]{32}$/);
 assert.doesNotThrow(()=>assertDisposable(target,'laptop'));
 for(const name of ['laptop','postgres','huy_restore_existing','huy_restore_bad;DROP DATABASE laptop'])assert.throws(()=>assertDisposable(name,'laptop'));
 assert.throws(()=>assertDisposable(target,target));
});
test('manifest validation rejects altered metadata and keeps hashes deterministic without exposing rows',()=>{
 assert.equal(digestRows(['{"a":1}','{"a":2}']),digestRows(['{"a":1}','{"a":2}']));
 assert.notEqual(digestRows(['{"a":1}']),digestRows(['{"a":2}']));
 const valid={format:1,archive:'database.dump',archiveSha256:'a'.repeat(64),bytes:100,inventory:{tables:[],schema:[],sequences:[]}};
 assert.doesNotThrow(()=>validateManifest(valid));
 for(const changed of [{archive:'../other.dump'},{archive:'C:/secret.dump'},{archiveSha256:'bad'},{format:2},{inventory:{tables:[{name:'users',count:1,rows:['private']}],schema:[],sequences:[]}}])assert.throws(()=>validateManifest({...valid,...changed}));
});
