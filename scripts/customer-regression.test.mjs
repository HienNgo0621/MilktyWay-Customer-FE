// API 03 UI/session regression checks. Mock transport + source contracts, no real customer data.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {build} from 'esbuild';
const built=await build({entryPoints:['src/customer/services/customerApi.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {createCustomerClient}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const base='http://localhost:4000/api/v1',id='11111111-1111-4111-8111-111111111111';
const profile={id,phone:'0900000000',fullName:'Khách kiểm thử',email:null,verifiedAt:null,joinedAt:null,membershipStatus:'ACTIVE'};
const ok=(data,meta)=>new Response(JSON.stringify({data,...(meta?{meta}:{})}),{status:200});
const fail=(status=401,code='AUTH_UNAUTHORIZED')=>new Response(JSON.stringify({error:{code,message:code}}),{status});
function fixture(mode='account',ttl=900){
 let now=1000000,token=0,valid=true,cookie='csrf-original',issueError=null,expireRead=false,failWrite=false,refreshCalls=0,csrfCalls=0,reads=0,writes=0;
 const scope=mode==='lookup'?'LOOKUP':'FULL';
 const credentials=()=>({accessToken:'token-'+(++token),tokenType:'Bearer',expiresIn:ttl,csrfToken:cookie,sessionKind:'CUSTOMER',scope});
 const c=createCustomerClient(base,async(url,opts)=>{
   const p=url.slice(base.length),bearer=opts.headers.Authorization;
   if(p==='/customers/otp/verify'){valid=true;return ok(credentials());}
   if(p==='/auth/me')return ok({...profile,kind:'CUSTOMER',sessionScope:scope});
   if(p==='/customers/me')return ok(profile);
   if(p==='/auth/csrf?kind=CUSTOMER'){csrfCalls++;if(issueError)throw Error(issueError);return valid?ok({csrfToken:cookie}):fail();}
   if(p==='/auth/refresh'){refreshCalls++;assert.equal(opts.headers['X-CSRF-Token'],cookie);return valid?ok(credentials()):fail();}
   if(p.startsWith('/customers/me/orders?')){reads++;if(expireRead&&bearer==='Bearer token-1')return fail();return ok([],{page:1,pageSize:10,total:0});}
   if(p==='/customers/me/complaints'&&opts.method==='POST'){writes++;return failWrite?fail():ok({id});}
   throw Error('Unexpected '+p);
 },()=>now,mode);
 return {c,advance:ms=>now+=ms,expireRead:()=>expireRead=true,failWrite:()=>failWrite=true,expireCookie:()=>valid=false,changeCookie:()=>cookie='different-cookie',error:v=>issueError=v,counts:()=>({refreshCalls,csrfCalls,reads,writes})};
}
test('401 safe reads refresh once and retry; simultaneous requests share refresh',async()=>{
 const f=fixture();await f.c.verifyOtp(id,'123456',false);f.expireRead();
 const result=await Promise.all([f.c.orders('ACTIVE'),f.c.orders('COMPLETED')]);assert.equal(result.length,2);assert.equal(f.counts().refreshCalls,1);assert.equal(f.counts().reads,4);
});
test('short TTL uses proportional refresh margin, not refresh on every API call',async()=>{
 const f=fixture('account',20);await f.c.verifyOtp(id,'123456',false);await f.c.orders('ACTIVE');assert.equal(f.counts().refreshCalls,0);
 f.advance(19000);await f.c.orders('ACTIVE');assert.equal(f.counts().refreshCalls,1);
});
test('401 complaint write does not silently repeat POST; next explicit action may refresh',async()=>{
 const f=fixture();await f.c.verifyOtp(id,'123456',false);f.failWrite();
 await assert.rejects(()=>f.c.createComplaint({orderId:id,category:'OTHER',content:'Nội dung kiểm thử'}),e=>e.status===401);
 assert.equal(f.counts().writes,1);assert.equal(f.counts().refreshCalls,0);
 await f.c.orders('COMPLETED');assert.equal(f.counts().refreshCalls,1);assert.equal(f.counts().writes,1);
});
test('transient refresh error keeps still-valid member token; next request can recover',async()=>{
 const f=fixture();await f.c.verifyOtp(id,'123456',false);f.advance(880000);f.error('offline');
 assert.equal(await f.c.access(),'token-1');assert.equal(f.counts().refreshCalls,0);
 f.error(null);assert.equal(await f.c.access(),'token-2');assert.equal(f.counts().refreshCalls,1);
});
test('genuinely expired cookie fails closed without repeated rotations; explicit OTP restores',async()=>{
 const f=fixture();await f.c.verifyOtp(id,'123456',false);f.advance(901000);f.expireCookie();
 await assert.rejects(()=>f.c.access(),e=>e.status===401);await assert.rejects(()=>f.c.access(),e=>e.status===401);
 assert.equal(f.counts().csrfCalls,1);assert.equal(f.counts().refreshCalls,0);
 await f.c.verifyOtp(id,'123456',false);assert.equal(await f.c.access(),'token-2');
});
test('different account cookie is not rotated or used as current member',async()=>{
 const f=fixture();await f.c.verifyOtp(id,'123456',false);f.advance(901000);f.changeCookie();
 await assert.rejects(()=>f.c.access(),e=>e.code==='AUTH_SESSION_CHANGED');assert.equal(f.counts().refreshCalls,0);
});
test('lookup 401 never refreshes member cookie',async()=>{
 const f=fixture('lookup');await f.c.verifyOtp(id,'123456',false);f.expireRead();
 await assert.rejects(()=>f.c.orders('ACTIVE'),e=>e.status===401);assert.equal(f.counts().csrfCalls,0);assert.equal(f.counts().refreshCalls,0);
});
test('UI source guards profile edit, deferred cancellation and complaint validation',()=>{
 const src=fs.readFileSync('src/customer/account/LiveAccount.tsx','utf8');
 assert.match(src,/if\(!editing\|\|busy\)return;/);assert.match(src,/key="edit-profile"[^>]*type="button"[^>]*onClick=\{e=>\{e\.preventDefault\(\)/);
 assert.match(src,/order\.canRequestCancel&&cancelOpen&&<form/);assert.match(src,/order\.canRequestCancel&&!cancelOpen&&<button type="button"/);
 const complaints=fs.readFileSync('src/customer/account/LiveAccountExtras.tsx','utf8');
 assert.match(complaints,/if\(!selected\)\{setError\(/);assert.match(complaints,/type="submit" className="account-primary" disabled=\{busy\}/);assert.match(complaints,/draft\.current=\{owner,selected,category,content\}/);
});
test('UI source keeps default address action separate from address selection and popup scrolling',()=>{
 const checkout=fs.readFileSync('src/customer/checkout/CheckoutDeliveryFields.tsx','utf8');
 assert.match(checkout,/await server\.defaultAddress\(row\.id\)/);
 assert.match(checkout,/<\/button>\s*\{row\.id!==account\.preferences\.defaultAddressId&&<button/);
 const css=fs.readFileSync('src/styles.css','utf8');
 assert.match(css,/\.dialog::-webkit-scrollbar,[\s\S]*?display:none; width:0; height:0/);
 assert.match(css,/\.faq-support-actions \{ margin-top: 14px/);
});

test('cross-tab Web Locks serializes rotating cookie requests',async()=>{
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator');
 let queue=Promise.resolve(),active=0,maximum=0,calls=0;
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request(name,work){
   assert.match(name,/milktyway-customer-refresh:/);calls++;
   const pending=queue.then(async()=>{active++;maximum=Math.max(maximum,active);try{return await work();}finally{active--;}});
   queue=pending.catch(()=>{});return pending;
 }}}});
 try{
   const a=fixture(),b=fixture();await Promise.all([a.c.restore(),b.c.restore()]);
   assert.equal(maximum,1);assert.equal(calls,2);
 }finally{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator;}
});
