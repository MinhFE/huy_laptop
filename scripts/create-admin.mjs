import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let hidden=false,password='';
const output=new Writable({write(chunk,encoding,done){if(!hidden)process.stdout.write(chunk,encoding);done();}});
output.columns=process.stdout.columns;
const prompt=createInterface({input:process.stdin,output,terminal:!!process.stdin.isTTY});
prompt.on('SIGINT',()=>{process.stdout.write('\n');process.exit(130);});
try{
 const name=await prompt.question('Họ và tên quản trị viên: ');
 const email=await prompt.question('Email: ');
 process.stdout.write('Mật khẩu (8–128 ký tự, nhập ẩn): ');
 hidden=true;password=await prompt.question('');hidden=false;process.stdout.write('\n');prompt.close();
 const code=await new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,['--import','tsx','src/auth/bootstrap-admin.ts'],{cwd:fileURLToPath(new URL('../apps/api/',import.meta.url)),windowsHide:true,stdio:['pipe','inherit','inherit']});
  child.on('error',reject);child.on('close',resolve);child.stdin.on('error',reject);
  child.stdin.end(JSON.stringify({name,email,password}));
 });
 process.exitCode=code??1;
 if(code===0)console.log('Đăng nhập tại http://127.0.0.1:5173/quan-tri/san-pham');
}catch{console.error('Không tạo được tài khoản. Kiểm tra dữ liệu, email trùng hoặc kết nối DB.');process.exitCode=1;}
finally{hidden=false;password='';prompt.close();}
