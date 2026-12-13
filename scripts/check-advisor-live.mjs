import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {parse} from 'dotenv';
import {Pool} from 'pg';
import {connectionSettings} from './lib/database-backup.mjs';

// Explicit opt-in: at most three paid model requests (two chat turns plus
// narration of confirmed results) through the running API.
// Deletes only this script's new anonymous session; daily usage stays counted.
async function main(){
 if(!process.argv.includes('--live'))throw new Error('Explicit --live required');
 const settings=connectionSettings(parse(await fs.readFile('apps/api/.env','utf8'))),pool=new Pool(settings.pool);
 let cookie='',id,tokenHash;const report={startedAt:new Date().toISOString(),scope:'Real HTTP + DeepSeek + PostgreSQL, synthetic anonymous session',checks:[]};
 async function request(path,body){
  const response=await fetch('http://127.0.0.1:3000/api/advisor/'+path,{method:body?'POST':'GET',signal:AbortSignal.timeout(30000),headers:{Origin:'http://127.0.0.1:5173','Content-Type':'application/json','X-Requested-With':'HuyLaptop',...(cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  assert.equal(response.status,body?201:200,'advisor HTTP status');
  const set=response.headers.get('set-cookie');if(set)cookie=set.split(';')[0];return (await response.json()).session;
 }
 try{
  let state=await request('session',{reset:false});id=state.id;
  tokenHash=createHash('sha256').update(cookie.slice('huy_advisor='.length)).digest('hex');
  const first={sessionId:id,version:state.version,requestId:randomUUID(),text:'Laptop học tập, ngân sách 20'};
  state=await request('messages',first);assert.equal(state.chatStatus,'ok');assert.equal(state.pendingNeeds.purpose,'office_study');assert.equal(state.pendingNeeds.budgetVnd,undefined);
  report.checks.push('Missing currency is not guessed; explicit study purpose retained');
  const repeated=await request('messages',first);assert.equal(repeated.version,state.version);report.checks.push('Replay does not reserve or call provider again');
  state=await request('messages',{sessionId:id,version:state.version,requestId:randomUUID(),text:'20 triệu đồng'});
  assert.equal(state.chatStatus,'ok');assert.equal(state.pendingNeeds.budgetVnd,20000000);assert.equal(state.pendingNeeds.purpose,'office_study');assert.deepEqual(state.pendingNeeds.unresolved,[]);
  report.checks.push('Clarified amount resolves its ambiguity');
  state=await request('needs',{sessionId:id,version:state.version,requestId:randomUUID(),needs:{...state.pendingNeeds,confirmed:true}});
  assert.equal(state.needs.confirmed,true);assert.ok(state.result?.id);report.rankingStatus=state.result.status;
  report.checks.push('Explicit confirmation captures ranking result with current source/parameter gate');
  const reloaded=await request('session');assert.equal(reloaded.version,state.version);assert.equal(reloaded.result.id,state.result.id);report.checks.push('Reload preserves confirmed needs and ranking snapshot');
  const audit=(await pool.query('SELECT ai FROM advisor_requests WHERE session_id=$1 AND ai IS NOT NULL ORDER BY created_at',[id])).rows.map(r=>r.ai);
  assert.equal(audit.length,3);assert.ok(audit.every(a=>a.status==='ok'&&a.promptVersion==='advisor-dialogue-v4'&&a.model&&a.usage?.total_tokens>0));
  report.audit=audit;report.providerCalls=audit.length;
 }finally{
  try{if(id&&tokenHash){const client=await pool.connect();try{
   await client.query('BEGIN');const owned=await client.query("SELECT id FROM advisor_sessions WHERE id=$1 AND token_hash=$2 AND auth_binding='guest' FOR UPDATE",[id,tokenHash]);
   assert.equal(owned.rowCount,1,'Cleanup owns only its synthetic session');
   await client.query('DELETE FROM advisor_requests WHERE session_id=$1',[id]);await client.query('DELETE FROM ranking_runs WHERE session_id=$1',[id]);await client.query('DELETE FROM advisor_sessions WHERE id=$1 AND token_hash=$2',[id,tokenHash]);await client.query('COMMIT');report.syntheticSessionRemoved=true;
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}}}finally{await pool.end();}
 }
 report.completedAt=new Date().toISOString();const path='docs/acceptance/results/provider-live/http-'+report.startedAt.replaceAll(':','-')+'.json';await fs.writeFile(path,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:true,report:path,calls:report.providerCalls,rankingStatus:report.rankingStatus,cleanup:report.syntheticSessionRemoved}));
}
main().catch(()=>{console.error('Live HTTP verification did not complete; no credentials or response bodies printed.');process.exitCode=1;});
