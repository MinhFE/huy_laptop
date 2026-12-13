import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { config } from 'dotenv';
import assert from 'node:assert/strict';
config({path:'apps/api/.env',quiet:true});
const pool=new Pool({connectionString:process.env.DATABASE_URL}),base=process.env.UI_BASE_URL||'http://127.0.0.1:5173';
const id=randomUUID(),adminEmail=`admin-test-${id}@example.test`,customerEmail=`customer-test-${id}@example.test`,password='Admin-test-'+randomUUID();
const headers={Origin:base,'Content-Type':'application/json','X-Requested-With':'HuyLaptop'};
const bootstrap=body=>new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['--import','tsx','src/auth/bootstrap-admin.ts'],{cwd:'apps/api',windowsHide:true,stdio:['pipe','pipe','pipe']});
  let output='';child.stdout.on('data',d=>{output+=d;});child.stderr.on('data',d=>{output+=d;});
  child.on('error',reject);child.on('close',code=>resolve({code,output}));child.stdin.end(JSON.stringify(body));
});
try {
  const input={name:'Admin kiểm thử',email:adminEmail,password};
  const created=await bootstrap(input);assert.equal(created.code,0);assert.ok(!created.output.includes(password));
  assert.equal((await pool.query('SELECT role FROM users WHERE email=$1',[adminEmail])).rows[0].role,'admin');
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE u.email=$1',[adminEmail])).rows[0].n,0);
  assert.equal((await bootstrap(input)).code,1);
  assert.equal((await bootstrap({...input,email:'invalid'})).code,1);
  const registered=await fetch(base+'/api/auth/register',{method:'POST',headers,body:JSON.stringify({...input,email:customerEmail})});assert.equal(registered.status,201);
  assert.equal((await bootstrap({...input,email:customerEmail})).code,1);
  assert.equal((await pool.query('SELECT role FROM users WHERE email=$1',[customerEmail])).rows[0].role,'customer');
  const login=await fetch(base+'/api/auth/login',{method:'POST',headers,body:JSON.stringify({email:adminEmail,password})});assert.equal(login.status,200);
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const admin=await fetch(base+'/api/admin/session',{headers:{Cookie:cookie}});assert.equal(admin.status,200);
  assert.equal((await admin.json()).account.role,'admin');
  console.log('Admin CLI: stdin input, unique admin, invalid/duplicate rejection, no customer promotion, admin route accepted; disposable identities removed.');
} finally {await pool.query('DELETE FROM users WHERE email=ANY($1::text[])',[[adminEmail,customerEmail]]);await pool.end();}
