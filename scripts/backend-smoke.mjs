// Read-only real-BE smoke. The optional POST /orders/quote only computes a quote.
// No OTP, login, session cookie, order creation, payment, or database writes.
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const args=process.argv.slice(2);
function option(name,fallback){
 const at=args.indexOf(name);if(at<0)return fallback;
 if(!args[at+1]||args[at+1].startsWith('--'))throw Error('Thiếu giá trị '+name);
 return args[at+1];
}
function pass(text){console.log('PASS: '+text);}
function skip(text){console.log('SKIP: '+text);incomplete=true;}
const load=async p=>{
 const r=await build({entryPoints:[p],bundle:true,platform:'node',format:'esm',write:false});
 return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
};
let incomplete=false;
try{
 if(args.includes('--help')){console.log('npm run smoke:customer -- --base http://localhost:3000/api/v1 --origin http://localhost:5173 [--quote]');process.exit(0);}
 for(let i=0;i<args.length;i++){if(args[i]==='--quote')continue;if(['--base','--origin'].includes(args[i])){i++;continue;}throw Error('Tùy chọn không hỗ trợ: '+args[i]);}
 const {apiBase,createLiveApi,isUuid,isMoney,validateQuote,quoteProblem}=await load('src/customer/services/liveApi.ts');
 const {toBranch,toProduct,defaultSelections,selectionError}=await load('src/customer/services/liveAdapters.ts');
 const base=apiBase(option('--base',process.env.VITE_API_BASE_URL||'http://localhost:3000/api/v1'));
 const rawOrigin=option('--origin','http://localhost:5173');
 const origin=new URL(rawOrigin).origin;if(rawOrigin!==origin||!/^https?:/.test(origin))throw Error('--origin phải là origin chính xác, không có path.');
 if(origin.startsWith('https:')&&base.startsWith('http:'))throw Error('FE HTTPS không được gọi BE HTTP.');
 const network=(url,options={})=>fetch(url,{...options,redirect:'error',signal:options.signal??AbortSignal.timeout(15000)});
 const root=base.slice(0,-'/api/v1'.length);
 for(const [path,status] of [['/health/live','ok'],['/health/ready','ready']]){
  const r=await network(root+path);assert(r.ok,'HTTP '+r.status+' '+path);
  assert.equal((await r.json()).status,status);pass(path);
 }
 const preflight=await network(base+'/orders',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type,x-requested-with,idempotency-key'}});
 assert(preflight.ok,'Preflight HTTP '+preflight.status);
 assert.equal(preflight.headers.get('access-control-allow-origin'),origin,'CORS_ORIGINS chưa cho phép '+origin);
 assert.equal(preflight.headers.get('access-control-allow-credentials'),'true','CORS credentials chưa được bật.');
 const allowed=(preflight.headers.get('access-control-allow-headers')||'').toLowerCase().split(',').map(x=>x.trim());
 for(const header of ['authorization','content-type','x-requested-with','idempotency-key'])assert(allowed.includes(header),'CORS thiếu '+header);
 pass('CORS preflight /orders (không đặt đơn)');
 const client=createLiveApi(base,async(url,options)=>{
  const r=await network(url,{...options,headers:{...options.headers,Origin:origin}});
  assert.equal(r.headers.get('access-control-allow-origin'),origin,'CORS thiếu origin FE.');
  return r;
 });
 const branches=await client.branches();
 for(const b of branches){
  assert(isUuid(b.id)&&typeof b.name==='string'&&typeof b.isActive==='boolean'&&typeof b.acceptsOnline==='boolean','Branch shape không hợp lệ.');
  assert(b.phone===null||typeof b.phone==='string','Thiếu phone ở GET /branches.');
  assert.equal(typeof b.operatingHours,'string','Thiếu operatingHours ở GET /branches.');
  assert(Array.isArray(b.deliveryZones),'Thiếu deliveryZones ở GET /branches.');
  for(const z of b.deliveryZones)assert(isUuid(z.id)&&z.branchId===b.id&&typeof z.name==='string'&&typeof z.areaCode==='string'&&isMoney(z.feeVnd)&&z.isActive===true,'Delivery zone public không hợp lệ.');
  toBranch(b);
 }
 pass('GET /branches: '+branches.length+' chi nhánh; contract phone, operatingHours, deliveryZones');
 const branch=branches.find(b=>b.isActive&&b.acceptsOnline);
 if(!branch){skip('Không có chi nhánh đang nhận đơn; chưa kiểm tra menu/quote.');}
 else{
  const menu=await client.menu(branch.id);
  assert.equal(menu.branch.id,branch.id);assert(Array.isArray(menu.products)&&Array.isArray(menu.categories)&&Array.isArray(menu.optionGroups),'Menu contract không hợp lệ.');
  const products=menu.products.map(p=>toProduct(p,menu));
  pass('GET /catalog/menu: '+products.length+' sản phẩm');
  const raw=menu.products.find(p=>p.isAvailable)??menu.products[0];
  if(!raw){skip('Menu rỗng; chưa kiểm tra chi tiết món/quote.');}
  else{
   const detail=await client.product(branch.id,raw.id);assert.equal(detail.id,raw.id);toProduct(detail,menu);
   pass('GET /catalog/menu/products/:productId');
  }
  if(args.includes('--quote')){
   let line=null;
   for(const product of products){
    for(const variant of product.live.variants){
     const options=Object.entries(defaultSelections(product)).map(([optionValueId,quantity])=>({optionValueId,quantity}));
     if(!selectionError(product,variant,options,1)){line={variantId:variant.id,quantity:1,options};break;}
    }
    if(line)break;
   }
   if(!line)skip('Không có món/size hợp lệ để báo giá.');
   else{
    const input={branchId:branch.id,channel:'ONLINE',lines:[line]};
    const q=validateQuote(await client.quote(input),input);
    const problem=quoteProblem(q);if(problem)skip('BE chưa chấp nhận cấu hình món hiện tại: '+problem);
    else{assert.equal(q.manualDiscountVnd??0,0);pass('POST /orders/quote: báo giá online hợp lệ, không có giảm giá thủ công');}
   }
  }else console.log('INFO: thêm --quote để kiểm tra báo giá. Không tạo đơn hàng.');
 }
 console.log(incomplete?'KẾT QUẢ: kiểm tra một phần; xem các mục SKIP.':'KẾT QUẢ: các API public đã kiểm tra đạt.');
 if(incomplete)process.exitCode=2;
}catch(e){console.error('FAIL: '+(e?.message||String(e)));process.exitCode=1;}
