// Contract-level tests using the actual Customer FE modules and BE main cbca3ec6 fixtures.
// These tests never contact a real customer database or place an order.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {build} from 'esbuild';
const load=async p=>{
  const r=await build({entryPoints:[p],bundle:true,platform:'node',format:'esm',write:false});
  return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
};
const {orderAmounts,orderLineAmount,validateOrderAmounts,refundTotalFromPayments}=await load('src/customer/services/orderAmounts.ts');
const {toBranch,toOrder}=await load('src/customer/services/liveAdapters.ts');
const {createLiveApi,validateQuote,quoteSignature}=await load('src/customer/services/liveApi.ts');
const {createCustomerClient}=await load('src/customer/services/customerApi.ts');
const B='11111111-1111-4111-8111-111111111111',Z='22222222-2222-4222-8222-222222222222',O='33333333-3333-4333-8333-333333333333',P='44444444-4444-4444-8444-444444444444',R='55555555-5555-4555-8555-555555555555',R2='66666666-6666-4666-8666-666666666666',C='77777777-7777-4777-8777-777777777777';
const base='http://localhost:3000/api/v1',at='2026-12-28T00:00:00Z';
const apiBranch={id:B,code:'CN01',name:'Chi nhánh thử',address:'Địa chỉ giả lập',phone:'0900000000',operatingHours:'08:00 - 22:00',isActive:true,acceptsOnline:true,maxPendingOnline:20,deliveryZones:[{id:Z,branchId:B,name:'Khu A',areaCode:'AREA-A',feeVnd:10000,isActive:true}]};
const amounts={subtotalVnd:100000,memberDiscountVnd:5000,promotionDiscountVnd:0,manualDiscountVnd:10000,shippingFeeVnd:0,totalVnd:85000};
const refund=(id,amountVnd)=>({id,paymentId:P,amountVnd,reason:'Trả hàng thử',createdAt:at,simulated:true});
const payment={id:P,orderId:O,method:'CASH',status:'SUCCEEDED',amountVnd:85000,simulated:true,checkoutUrl:null,qrContent:null,expiresAt:null,createdAt:at,completedAt:at,refunds:[refund(R,20000)]};
const posOrder={...amounts,id:O,code:'CN01-TEST',branch:{id:B,code:'CN01',name:'Chi nhánh thử'},channel:'COUNTER',status:'COMPLETED',paymentMethod:'CASH',paymentStatus:'PARTIALLY_REFUNDED',recipient:null,note:'',items:[{id:R,productId:C,variantId:Z,sku:'TEST-M',productName:'Trà',sizeCode:'M',quantity:2,unitPriceVnd:50000,lineTotalVnd:100000,discountVnd:15000,options:[]}],createdAt:at,timeline:[],canRequestCancel:false,payments:[{method:'CASH',status:'SUCCEEDED',amountVnd:85000,createdAt:at,completedAt:at}]};
const response=(data,meta)=>new Response(JSON.stringify({data,...(meta?{meta}:{})}),{headers:{'Content-Type':'application/json'}});
test('M01: customer POS history keeps the BE total and all discount components',()=>{
 assert.deepEqual(orderAmounts(posOrder),{otherDiscountVnd:5000,manualDiscountVnd:10000,totalVnd:85000});
 assert.equal(validateOrderAmounts(posOrder),posOrder);
 assert.equal(orderLineAmount(posOrder.items[0]),100000);
 assert.equal(orderLineAmount({...posOrder.items[0],unitPriceVnd:999}),100000);
 assert.throws(()=>validateOrderAmounts({...posOrder,totalVnd:95000}),/không khớp/);
 assert.throws(()=>orderAmounts({...amounts,manualDiscountVnd:-1}),/không khớp/);
});
test('older BE order without manual discount keeps compatible display; zero total valid',()=>{
 const {manualDiscountVnd,...legacy}=amounts;
 assert.equal(orderAmounts({...legacy,totalVnd:95000}).manualDiscountVnd,0);
 assert.equal(orderLineAmount({unitPriceVnd:15000,quantity:3}),45000);
 assert.equal(orderAmounts({subtotalVnd:5000,memberDiscountVnd:5000,promotionDiscountVnd:0,manualDiscountVnd:0,shippingFeeVnd:0,totalVnd:0}).totalVnd,0);
});
test('online quote explicitly supports zero M01 without submitting manualDiscount',async()=>{
 const input={branchId:B,channel:'ONLINE',lines:[{variantId:C,quantity:1,options:[]}]};
 const quote={branchId:B,channel:'ONLINE',isValid:true,lines:[{status:'OK',quantity:1,lineTotalVnd:50000,snapshot:{unitPriceVnd:50000,variantId:C,options:[]}}],subtotalVnd:50000,memberDiscountVnd:0,promotionDiscountVnd:0,manualDiscountVnd:0,shippingFeeVnd:15000,totalVnd:65000};
 const api=createLiveApi(base,async(url,opts)=>{assert.equal(url,base+'/orders/quote');assert.deepEqual(JSON.parse(opts.body),input);return response(quote);});
 assert.equal(validateQuote(await api.quote(input),input).manualDiscountVnd,0);
 assert.equal(quoteSignature(quote),quoteSignature({...quote,manualDiscountVnd:undefined}));
 assert.throws(()=>validateQuote({...quote,manualDiscountVnd:1},input),/giảm giá thủ công/);
 const online={...posOrder,channel:'ONLINE',paymentMethod:'COD',paymentStatus:'UNPAID',recipient:{name:'Test',phone:'0900000000',address:'Test street'},manualDiscountVnd:0,totalVnd:95000};
 assert.equal(toOrder(online).total,95000);
 assert.throws(()=>toOrder({...online,manualDiscountVnd:10000}),/giảm giá thủ công/);
});
test('public branch fields preserved; zones never change availability or quote fees',async()=>{
 const raw={...apiBranch,deliveryZones:[...apiBranch.deliveryZones,{...apiBranch.deliveryZones[0],id:R,isActive:false},{...apiBranch.deliveryZones[0],id:R2,branchId:C}]};
 const api=createLiveApi(base,async(url)=>{assert.equal(url,base+'/branches?page=1&pageSize=100');return response([raw],{page:1,pageSize:100,total:1});});
 const branch=toBranch((await api.branches())[0]);
 assert.equal(branch.phone,raw.phone);assert.equal(branch.operatingHours,raw.operatingHours);
 assert.deepEqual(branch.deliveryZones,apiBranch.deliveryZones);assert.equal(branch.open,true);
 assert.equal(toBranch({...raw,acceptsOnline:false}).open,false);
 assert.equal(toBranch({...raw,phone:null,operatingHours:'',deliveryZones:[]}).phone,undefined);
 assert.equal(toBranch({...raw,deliveryZones:undefined}).deliveryZones,undefined);
});
test('RET partial-refund ledger may grow without changing order payment status',()=>{
 assert.equal(refundTotalFromPayments([payment],O),20000);
 const second={...payment,refunds:[...payment.refunds,refund(R2,15000)]};
 assert.equal(refundTotalFromPayments([second],O),35000);
 assert.equal(refundTotalFromPayments([{...payment,refunds:[refund(R,85000)]}],O),85000);
 assert.equal(refundTotalFromPayments([{...payment,refunds:[]}],O),0);
 assert.equal(refundTotalFromPayments([],O),0);
});
test('missing/invalid/duplicate/wrong-order refund ledger cannot be reported as zero or counted twice',()=>{
 for(const rows of [[{...payment,refunds:undefined}],[{...payment,orderId:C}],[payment,payment],[{...payment,refunds:[refund(R,20000),refund(R,20000)]}],[{...payment,refunds:[refund(R,85001)]}],[{...payment,refunds:[{...refund(R,1),paymentId:C}]}]]){
  assert.equal(refundTotalFromPayments(rows,O),null);
 }
});
function customerFixture(mode='account'){
 const calls=[];let refundRows=[payment],points=200;
 const scope=mode==='lookup'?'LOOKUP':'FULL';
 const profile={id:C,phone:'0900000000',fullName:'Test',email:null,verifiedAt:at,joinedAt:at,membershipStatus:'ACTIVE'};
 const client=createCustomerClient(base,async(url,opts)=>{
  const path=url.slice(base.length);calls.push({path,method:opts.method,auth:opts.headers.Authorization});
  if(path==='/customers/otp/verify')return response({accessToken:'test-token',tokenType:'Bearer',expiresIn:900,csrfToken:'csrf',sessionKind:'CUSTOMER',scope});
  if(path==='/auth/me')return response({...profile,kind:'CUSTOMER',sessionScope:scope});
  if(path==='/customers/me')return response(profile);
  if(path==='/customers/me/orders/'+O)return response(posOrder);
  if(path==='/orders/'+O+'/payments')return response(refundRows);
  if(path==='/customers/me/loyalty')return response({points,tier:'BRONZE',nextTier:null,progressPercent:100,benefit:{flatDiscountVnd:0,discountPercent:0},tiers:[],asOf:at});
  if(path==='/customers/me/loyalty/transactions?page=1&pageSize=10')return response([{id:R2,type:'ADJUST',points:-15,balanceAfter:points,note:'Điều chỉnh sau trả hàng',expiresAt:null,createdAt:at,order:{id:O,code:posOrder.code,totalVnd:85000}}],{page:1,pageSize:10,total:1});
  throw Error('Unexpected '+path);
 },Date.now,mode);
 return {client,calls,setRefunds(rows){refundRows=rows;},setPoints(v){points=v;}};
}
test('full customer reads POS order/refunds and adjusted loyalty from existing customer endpoints only',async()=>{
 const f=customerFixture();await f.client.verifyOtp(C,'123456',false);
 assert.equal(validateOrderAmounts(await f.client.order(O)).manualDiscountVnd,10000);
 assert.equal(refundTotalFromPayments(await f.client.payments(O),O),20000);
 f.setRefunds([{...payment,refunds:[refund(R,20000),refund(R2,15000)]}]);
 assert.equal(refundTotalFromPayments(await f.client.payments(O),O),35000);
 assert.equal((await f.client.loyalty()).points,200);
 f.setPoints(185);assert.equal((await f.client.loyalty()).points,185);
 assert.equal((await f.client.loyaltyTransactions()).data[0].type,'ADJUST');
 assert.equal((await f.client.loyaltyTransactions()).data[0].balanceAfter,185);
 assert(f.calls.filter(x=>x.path.startsWith('/orders/')||x.path.startsWith('/customers/me/')).every(x=>x.method==='GET'&&x.auth==='Bearer test-token'));
});
test('lookup can display the BE manual discount/refund status but never fetch payment ledger or loyalty',async()=>{
 const f=customerFixture('lookup');await f.client.verifyOtp(C,'123456',false);
 const order=validateOrderAmounts(await f.client.order(O));
 assert.equal(order.paymentStatus,'PARTIALLY_REFUNDED');
 assert.equal(orderAmounts(order).manualDiscountVnd,10000);
 const n=f.calls.length;
 await assert.rejects(()=>f.client.payments(O),/Phiên tra cứu/);
 await assert.rejects(()=>f.client.loyalty(),/Phiên tra cứu/);
 assert.equal(f.calls.length,n);
});
test('UI source ties new fields into existing rows, refreshes ledger independently of payment status, reloads both loyalty views and keeps guest COD gate',()=>{
 const account=fs.readFileSync('src/customer/account/LiveAccount.tsx','utf8');
 assert.match(account,/orderAmounts\(order\)\.manualDiscountVnd>0/);
 assert.match(account,/money\(orderLineAmount\(i\)\)/);
 assert.match(account,/if\(readOnly\)return;/);
 assert.match(account,/window\.setInterval\(refresh,15000\)/);
 assert.match(account,/refundTotalFromPayments\(rows,order\.id\)/);
 const extra=fs.readFileSync('src/customer/account/LiveAccountExtras.tsx','utf8');
 assert.match(extra,/usePaged<LoyaltyTransaction>\(load,page,refreshVersion\)/);
 assert.match(extra,/LoyaltyCard client=\{client\} refreshVersion=\{refreshVersion\}/);
 const app=fs.readFileSync('src/customer/App.tsx','utf8');
 assert.match(app,/branch\.operatingHours/);assert.match(app,/branch\.deliveryZones\?\.length/);
 assert.match(app,/paymentTestEnabled&&actorId\?paymentMethod:"COD"/);
});
