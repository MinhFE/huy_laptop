import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const base=process.env.UI_BASE_URL||'http://127.0.0.1:5173';
const output='docs/acceptance/results/screenshots/v2.6';
mkdirSync(output,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const results=[];
try {
 const page=await browser.newPage({viewport:{width:1280,height:1024}});
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base+'/__preview/');
 await page.getByRole('heading',{name:'Chọn laptop phù hợp với bạn.'}).waitFor({timeout:10000});
 await page.getByRole('link',{name:'Xem chi tiết',exact:true}).first().waitFor();
 const minimum=page.getByRole('slider',{name:'Giá tối thiểu'}),maximum=page.getByRole('slider',{name:'Giá tối đa'});
 const dragEndpoint=async(offset)=>{
  await page.getByRole('heading',{level:1}).click();
  const box=await maximum.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();await page.mouse.move(box.x+box.width/2+offset,box.y+box.height/2,{steps:8});await page.mouse.up();
 };
 await minimum.focus();await page.keyboard.press('End');
 await dragEndpoint(-60);
 assert.ok(Number(await minimum.getAttribute('aria-valuenow'))<Number(await maximum.getAttribute('aria-valuenow')),'Pointer can separate coincident handles at ceiling');
 await page.getByRole('button',{name:'Xóa lọc',exact:true}).click();
 await maximum.focus();await page.keyboard.press('Home');
 await dragEndpoint(60);
 assert.ok(Number(await maximum.getAttribute('aria-valuenow'))>0,'Pointer can separate coincident handles at zero');
 await page.getByRole('button',{name:'Xóa lọc',exact:true}).click();
 await minimum.focus();await page.keyboard.press('ArrowRight');
 assert.equal(await minimum.getAttribute('aria-valuenow'),'500000');
 assert.equal(new URL(page.url()).searchParams.get('minPrice'),'500000');
 await maximum.focus();await page.keyboard.press('Home');
 assert.equal(await maximum.getAttribute('aria-valuenow'),'500000');
 await minimum.focus();await page.keyboard.press('End');
 assert.equal(await minimum.getAttribute('aria-valuenow'),'500000');
 await page.getByRole('heading',{name:'Không tìm thấy laptop phù hợp'}).waitFor();
 assert.equal(new URL(page.url()).searchParams.get('page'),'1');
 await page.getByRole('button',{name:'Xóa lọc',exact:true}).click();await page.waitForURL(base+'/__preview/');
 await page.getByRole('checkbox',{name:'ASUS',exact:true}).check();
 await page.getByRole('checkbox',{name:'Lenovo',exact:true}).check();
 await page.waitForURL(/brands=/);
 assert.equal(new URL(page.url()).searchParams.get('brands'),'ASUS,Lenovo');
 results.push('Catalog immediate filtering/reset, keyboard and coincident pointer handles, multi-brand query');
 await page.goto(base+'/__preview/dang-ky');
 await page.getByLabel('Họ và tên').fill('Nguyễn Văn A');
 await page.getByRole('textbox',{name:'Email',exact:true}).fill('khach@example.com');
 await page.getByLabel(/^Mật khẩu/).fill('test-pass-123');
 await page.getByLabel(/^Xác nhận mật khẩu/).fill('different-pass');
 await page.getByRole('button',{name:'Tạo tài khoản',exact:true}).click();
 await page.getByText('Mật khẩu xác nhận chưa khớp.').waitFor();
 await page.getByRole('button',{name:'Hiện mật khẩu',exact:true}).click();
 assert.equal(await page.getByLabel(/^Mật khẩu/).getAttribute('type'),'text');
 results.push('Account validation and password visibility');
 await page.goto(base+'/__preview/gio-hang');
 await page.getByRole('heading',{name:/Giỏ hàng của bạn/}).waitFor();
 await page.getByRole('button',{name:/Tăng số lượng/}).first().click();
 assert.match(await page.locator('.cart-summary').innerText(),/55\.700\.000/);
 await page.getByRole('button',{name:/Giảm số lượng/}).first().click();
 await page.getByRole('link',{name:/Tiếp tục thanh toán/}).click();
 await page.getByRole('button',{name:'Đặt hàng',exact:true}).click();
 assert.match(page.url(),/thanh-toan$/);
 await page.getByLabel('Họ và tên').fill('Nguyễn Văn A');
 await page.getByLabel('Số điện thoại').fill('0912345678');
 await page.getByLabel('Địa chỉ nhận hàng').fill('123 Đường A, TP. Hồ Chí Minh');
 await page.getByRole('button',{name:'Đặt hàng',exact:true}).click();
 await page.getByRole('heading',{name:'Đặt hàng thành công',exact:true}).waitFor();
 assert.match(await page.locator('.success-card').innerText(),/35\.800\.000/);
 await page.getByRole('link',{name:'Xem đơn hàng',exact:true}).click();
 await page.getByRole('button',{name:'Hủy đơn hàng',exact:true}).click();
 await page.getByText('Đã hoàn tiền',{exact:true}).waitFor();
 results.push('Preview cart totals, required checkout, order result and cancellation');
 const screens=[
  ['s01','/','Chọn laptop phù hợp với bạn.'],['s02','/san-pham/M1L001','ASUS Zenbook 14 OLED UX3405MA'],
  ['s03','/so-sanh','So sánh laptop'],['s04','/tu-van','Tư vấn chọn máy'],
  ['s05','/dang-nhap','Đăng nhập tài khoản'],['s06','/dang-ky','Đăng ký tài khoản'],
  ['s07','/tai-khoan','Hồ sơ cá nhân'],['s08','/gio-hang',/Giỏ hàng của bạn/],
  ['s09','/thanh-toan','Thanh toán'],['s10','/don-hang','Đơn hàng của tôi'],
  ['s11','/don-hang/HL-20261105-001',/Chi tiết đơn hàng/],
  ['s12','/dat-hang-thanh-cong/HL-20261105-001','Đặt hàng thành công'],
 ];
 let sharedHeader;
 for(const [code,path,title] of screens){
  await page.goto(base+'/__preview'+path);
  await page.getByRole('heading',{name:title,level:1,exact:typeof title==='string'}).waitFor();
  await page.locator('.loading').waitFor({state:'hidden'});
  await page.evaluate(()=>document.fonts.ready);
  const header=await page.locator('.store-header').boundingBox();
  if(!sharedHeader)sharedHeader=header;else assert.deepEqual(header,sharedHeader,code+' header geometry');
  const crumb=page.getByRole('navigation',{name:'Đường dẫn trang'});
  assert.equal(await crumb.count(),code==='s01'?0:1);
  if(code!=='s01')assert.equal((await crumb.boundingBox()).height,56);
  assert.equal(await page.locator('.store-footer').count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,code+' desktop overflow');
  assert.doesNotMatch(await page.locator('body').innerText(),/mô phỏng|không trừ tiền thật|VAT|Tiết kiệm 1\.600/i);
  await page.screenshot({path:output+'/'+code+'-1280.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,code+' narrow overflow');
  await page.screenshot({path:output+'/'+code+'-390.png',fullPage:true});
  await page.setViewportSize({width:1280,height:1024});
  results.push(code+' rendered; shared layout; 1280/390 no page overflow');
 }
 await page.goto(base+'/__preview/don-hang');
 await page.getByRole('button',{name:/^Đã hủy/}).click();
 assert.equal(await page.locator('.order-card').count(),1);
 assert.match(await page.locator('.order-card').innerText(),/HL-20261104-002/);
 await page.getByRole('button',{name:/^Đã xác nhận/}).click();
 await page.getByRole('heading',{name:'Chưa có đơn hàng phù hợp'}).waitFor();
 await page.goto(base+'/__preview/gio-hang');
 await page.getByRole('button',{name:/^Xóa ASUS/}).first().click();
 await page.getByRole('button',{name:/^Xóa ASUS/}).first().click();
 await page.getByRole('heading',{name:'Giỏ hàng của bạn đang trống'}).waitFor();
 assert.equal(await page.getByRole('link',{name:/Tiếp tục thanh toán/}).count(),0);
 await page.goto(base+'/__preview/dat-hang-thanh-cong/UNKNOWN');
 await page.getByRole('heading',{name:'Không tìm thấy thông tin đơn hàng'}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Đặt hàng thành công',exact:true}).count(),0);
 results.push('Empty cart, order status filters, unknown order cannot show success');
 await page.goto(base+'/dang-nhap');
 await page.getByRole('textbox',{name:'Email',exact:true}).fill('not-a-real-account@example.com');
 await page.getByLabel(/^Mật khẩu/).fill('not-a-real-password');
 await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
 await page.getByRole('alert').filter({hasText:'Email hoặc mật khẩu chưa đúng.'}).waitFor();
 assert.match(page.url(),/dang-nhap$/);
 assert.doesNotMatch(await page.evaluate(()=>JSON.stringify({...localStorage,...sessionStorage})),/not-a-real/);
 results.push('Normal mode does not fabricate login or persist credentials');
 assert.deepEqual(errors,[]);
 writeFileSync(output+'/checks.json',JSON.stringify({date:new Date().toISOString(),browser:browser.version(),results},null,2));
 console.log(results.join('\n'));
} finally {await browser.close();}
