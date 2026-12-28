// Contract tests against the exact BE handoff response shapes; no real requests or data.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const load=async p=>{const r=await build({entryPoints:[p],bundle:true,platform:'node',format:'esm',write:false});return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));};
const {createCustomerClient,cancellationLabel}=await load('src/customer/services/customerApi.ts');
const {addressesView,favoritesView,validateLoyalty}=await load('src/customer/services/accountApiTypes.ts');
const id='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',branch='33333333-3333-4333-8333-333333333333',base='http://localhost:4000/api/v1',phone='0900000000';
const profile={id,phone,fullName:'Test',email:null,verifiedAt:null,joinedAt:'2026-12-24T00:00:00Z',membershipStatus:'ACTIVE'};
const credential=(scope)=>({accessToken:'token-'+scope,tokenType:'Bearer',expiresIn:900,csrfToken:'csrf',sessionKind:'CUSTOMER',scope});
const response=(data,status=200,meta)=>new Response(JSON.stringify({data,...(meta?{meta}:{})}),{status,headers:{'Content-Type':'application/json'}});
const fail=(code,status)=>new Response(JSON.stringify({error:{code,message:code}}),{status});
const noContent=()=>new Response(null,{status:204});
const fields={label:'Nhà',recipientName:'Test',phone,address:'Địa chỉ thử nghiệm'};
const time='2026-12-25T00:00:00Z';
const address=(id,isDefault)=>({id,...fields,isDefault,createdAt:time,updatedAt:time});
const favorite={productId:other,code:'T01',name:'Trà thử',imageUrl:null,availability:'AVAILABLE',addedAt:time};
const loyalty={points:220,tier:'SILVER',nextTier:{tier:'GOLD',minPoints:500,pointsNeeded:280},progressPercent:6,benefit:{flatDiscountVnd:0,discountPercent:5},tiers:[],asOf:time};
const complaint={id:other,order:{id,code:'TEST'},branch:{id:branch,name:'Test'},category:'PRODUCT_QUALITY',content:'Nội dung kiểm thử đủ dài',status:'RESOLVED',response:'Đã xử lý',respondedAt:time,createdAt:time};
function fixture(mode='account',handle=()=>{throw Error('Unexpected API');}){
 const seen=[];const scope=mode==='lookup'?'LOOKUP':'FULL';
 const c=createCustomerClient(base,async(url,opts)=>{
  const path=url.slice(base.length),body=opts.body?JSON.parse(opts.body):undefined;
  seen.push({path,body,method:opts.method,credentials:opts.credentials,auth:opts.headers.Authorization});
  if(path==='/customers/otp/request')return response({challengeId:id,purpose:body.purpose,expiresIn:300,resendAfterSeconds:0},202);
  if(path==='/customers/otp/verify')return response(credential(scope));
  if(path==='/auth/me')return response({...profile,kind:'CUSTOMER',sessionScope:scope});
  if(path==='/customers/me')return response(profile);
  if(path==='/auth/logout')return noContent();
  return handle(path,opts,body);
 },Date.now,mode);
 return {c,seen};
}
test('API03 LOGIN and LOOKUP use different purpose and scope; zero resend delay follows BE',async()=>{
 for(const mode of ['account','lookup']){
  const {c,seen}=fixture(mode);await c.requestOtp(phone);
  assert.equal(seen[0].body.purpose,mode==='lookup'?'LOOKUP':'LOGIN');
  assert.equal(c.otpWait('send',phone).seconds,0);
  await c.verifyOtp(id,'654321',false);
  assert.equal(seen[1].credentials,mode==='lookup'?'omit':'include');
  assert.equal(await c.access(),'token-'+(mode==='lookup'?'LOOKUP':'FULL'));
  assert.equal(seen.some(s=>s.path==='/customers/me'),mode==='account');
 }
});
test('API03 lookup cannot call account, complaint, payment and enrollment endpoints',async()=>{
 const {c,seen}=fixture('lookup',(path)=>path.includes('/orders')?response([]):fail('FORBIDDEN',403));
 await c.requestOtp(phone);await c.verifyOtp(id,'654321',false);
 const calls=seen.length;
 for(const call of [()=>c.addresses(),()=>c.addAddress(fields),()=>c.updateAddress(id,{isDefault:true}),()=>c.deleteAddress(id),()=>c.favorites(),()=>c.addFavorite(id),()=>c.removeFavorite(id),()=>c.loyalty(),()=>c.loyaltyTransactions(),()=>c.complaints(),()=>c.complaint(id),()=>c.createComplaint({orderId:id,category:'OTHER',content:'Nội dung kiểm thử'}),()=>c.payments(id),()=>c.payment(id),()=>c.createPayment(id,'MOMO',other),()=>c.cancelPayment(id),()=>c.enroll('Test')])await assert.rejects(call,/Phiên tra cứu/);
 assert.equal(seen.length,calls);
 await c.orders('ACTIVE');assert.equal(seen.at(-1).auth,'Bearer token-LOOKUP');
});
test('API03 rejects legacy or mismatched OTP challenge/credential scopes',async()=>{
 for(const wrong of ['FULL',undefined]){
  const c=createCustomerClient(base,async(url)=>url.endsWith('/request')?response({challengeId:id,expiresIn:300,purpose:'LOOKUP'},202):url.endsWith('/verify')?response({...credential('LOOKUP'),scope:wrong}):noContent(),Date.now,'lookup');
  await c.requestOtp(phone);await assert.rejects(()=>c.verifyOtp(id,'654321',false),/phạm vi phiên OTP/);await assert.rejects(()=>c.access(),e=>e.code==='LOOKUP_EXPIRED');
 }
 const legacy=createCustomerClient(base,async()=>response({challengeId:id,expiresIn:300},202),Date.now,'lookup');
 await assert.rejects(()=>legacy.requestOtp(phone),/mục đích OTP/);
});
test('API03 address book CRUD maps server UUID and default; no account IDs from client',async()=>{
 let rows=[address(id,true)];
 const {c,seen}=fixture('account',(path,opts,body)=>{
  if(path==='/customers/me/addresses'&&opts.method==='GET')return response(rows);
  if(path==='/customers/me/addresses'&&opts.method==='POST'){assert.deepEqual(body,{...fields,isDefault:true});rows=[address(id,false),address(other,true)];return response(rows[1],201);}
  if(path.endsWith('/'+id)&&opts.method==='PATCH'){assert.deepEqual(body,{isDefault:true});rows=[address(id,true),address(other,false)];return response(rows[0]);}
  if(path.endsWith('/'+id)&&opts.method==='DELETE'){rows=[address(other,true)];return noContent();}
  throw Error(path);
 });
 await c.verifyOtp(id,'654321',false);
 assert.equal(addressesView(await c.addresses()).defaultAddressId,id);
 const created=await c.addAddress({...fields,isDefault:true});assert.equal(created.id,other);
 assert.equal(addressesView(await c.addresses()).defaultAddressId,other);
 await c.updateAddress(id,{isDefault:true});assert.equal(addressesView(await c.addresses()).defaultAddressId,id);
 await c.deleteAddress(id);assert.equal(addressesView(await c.addresses()).defaultAddressId,other);
 assert(seen.filter(s=>s.path.includes('/addresses')).every(s=>s.auth==='Bearer token-FULL'));
 assert.throws(()=>addressesView([address(id,true),address(other,true)]),/không hợp lệ/);
});
test('API03 favorites use product UUID, optional branch and idempotent PUT/DELETE',async()=>{
 let rows=[];const {c,seen}=fixture('account',(path,opts)=>{
  if(path.startsWith('/customers/me/favorites?'))return response(rows.map(x=>({...x,availability:'UNAVAILABLE_AT_BRANCH'})));
  if(path==='/customers/me/favorites')return response(rows);
  if(path.endsWith('/'+other)&&opts.method==='PUT'){rows=[favorite];return noContent();}
  if(path.endsWith('/'+other)&&opts.method==='DELETE'){rows=[];return noContent();}
  throw Error(path);
 });
 await c.verifyOtp(id,'654321',false);await c.addFavorite(other);await c.addFavorite(other);assert.equal((await c.favorites()).length,1);
 assert.equal((await c.favorites(branch))[0].availability,'UNAVAILABLE_AT_BRANCH');assert.equal(seen.at(-1).path,'/customers/me/favorites?branchId='+branch);
 await c.removeFavorite(other);assert.deepEqual(await c.favorites(),[]);
 assert.throws(()=>favoritesView([{...favorite,productId:'SKU1'}]),/không hợp lệ/);
});
test('API03 loyalty uses server points, tier, benefit and transaction pagination',async()=>{
 const txn={id:other,type:'EARN',points:20,balanceAfter:220,note:'',expiresAt:null,createdAt:time,order:null};
 const {c}=fixture('account',(path)=>path==='/customers/me/loyalty'?response(loyalty):path==='/customers/me/loyalty/transactions?page=2&pageSize=10'?response([txn],200,{page:2,pageSize:10,total:12}):fail('NOT_FOUND',404));
 await c.verifyOtp(id,'654321',false);assert.deepEqual(await c.loyalty(),loyalty);const r=await c.loyaltyTransactions(2);assert.deepEqual(r.data,[txn]);assert.equal(r.meta.total,12);assert.throws(()=>validateLoyalty({...loyalty,points:-1}),/không hợp lệ/);
});
test('API03 complaint create/list/detail and BE business rejection; no silent success',async()=>{
 const input={orderId:id,category:'PRODUCT_QUALITY',content:complaint.content};let created=false;
 const {c}=fixture('account',(path,opts,body)=>{
  if(path==='/customers/me/complaints'&&opts.method==='POST'){assert.deepEqual(body,input);if(created)return fail('OR_COMPLAINT_OPEN',409);created=true;return response({...complaint,status:'OPEN',response:null},201);}
  if(path==='/customers/me/complaints?page=1&pageSize=10')return response([complaint],200,{page:1,pageSize:10,total:1});
  if(path==='/customers/me/complaints/'+other)return response(complaint);
  return fail('NOT_FOUND',404);
 });
 await c.verifyOtp(id,'654321',false);assert.equal((await c.createComplaint(input)).status,'OPEN');
 await assert.rejects(()=>c.createComplaint(input),e=>e.code==='OR_COMPLAINT_OPEN');assert.equal((await c.complaints()).data[0].response,'Đã xử lý');assert.equal((await c.complaint(other)).status,'RESOLVED');
});
test('API03 reads refund history for full sessions only; all cancellation reasons documented',async()=>{
 const refund={id:other,paymentId:id,amountVnd:10000,reason:'Test',createdAt:time};
 const {c}=fixture('account',path=>path==='/orders/'+id+'/payments'?response([{id,orderId:id,refunds:[refund]}]):fail('NOT_FOUND',404));
 await c.verifyOtp(id,'654321',false);assert.deepEqual((await c.payments(id))[0].refunds,[refund]);
 for(const reason of ['CUSTOMER_REQUEST','STORE_REJECTED','STORE_CANCELLED','OUT_OF_STOCK','DELIVERY_FAILED','PAYMENT_EXPIRED','CONFIRMATION_TIMEOUT'])assert(cancellationLabel(reason));
});
