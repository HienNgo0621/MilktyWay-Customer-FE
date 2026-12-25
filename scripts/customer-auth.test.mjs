import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';
const load=async p=>{const r=await build({entryPoints:[p],bundle:true,platform:'node',format:'esm',write:false});return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));};
const {createCustomerClient,hasMemberSession,memberIntentId,cancellationLabel}=await load('src/customer/services/customerApi.ts');const {createLiveApi}=await load('src/customer/services/liveApi.ts');const {preparePending,clearPending}=await load('src/customer/services/liveSession.ts');
const id='12345678-1234-4234-8234-123456789012',key='12345678-1234-4234-8234-123456789013',base='http://localhost:4000/api/v1';
const p={id,phone:'0900001234',fullName:null,email:null,verifiedAt:'2026-12-21',joinedAt:null,membershipStatus:'NONE'},member={...p,fullName:'Test',joinedAt:'2026-12-21',membershipStatus:'ACTIVE'};
const credentials={accessToken:'access-test',tokenType:'Bearer',expiresIn:900,csrfToken:'csrf-test',sessionKind:'CUSTOMER',scope:'FULL'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
const response=(data,status=200)=>json({data},status);
function fixture(profile=p){const seen=[];let current=profile;const c=createCustomerClient(base,async(url,opts)=>{const path=url.slice(base.length),body=opts.body?JSON.parse(opts.body):undefined;seen.push({path,opts,body});if(path==='/auth/csrf?kind=CUSTOMER')return response({csrfToken:'csrf-test'});if(path==='/auth/refresh'||path==='/customers/otp/verify')return response(credentials);if(path==='/auth/me')return response({...current,kind:'CUSTOMER',sessionScope:'FULL'});if(path==='/customers/me'&&opts.method==='PATCH'){current={...current,...body};return response(current);}if(path==='/customers/me')return response(current);if(path==='/customers/otp/request')return response({challengeId:id,expiresIn:300,purpose:'LOGIN',resendAfterSeconds:60},202);if(path==='/customers/membership'){current=member;return response(current,201);}if(path==='/auth/logout')return new Response(null,{status:204});if(path.includes('/cancel-requests'))return response({id,cancelRequest:{status:'PENDING'}},201);if(path.startsWith('/customers/me/orders?'))return json({data:[],meta:{page:1,pageSize:10,total:0,counts:{ACTIVE:0,COMPLETED:0,CANCELLED:0}}});if(path.startsWith('/customers/me/orders/'))return response({id});if(path.endsWith('/payments')&&opts.method==='POST')return response({id,orderId:id,status:'PENDING',simulated:true},201);if(path.endsWith('/payments'))return response([]);if(path.endsWith('/cancel'))return response({id,status:'CANCELLED'});if(path.startsWith('/payments/'))return response({id,status:'SUCCEEDED'});throw Error('Unexpected route '+path);});return {c,seen};}
test('OTP request/verify, verified nonmember, enrollment, profile PATCH and logout',async()=>{const {c,seen}=fixture();assert.equal((await c.requestOtp(p.phone)).challengeId,id);assert.deepEqual(seen[0].body,{phone:p.phone,purpose:'LOGIN'});assert.equal((await c.verifyOtp(id,'654321',false)).membershipStatus,'NONE');assert.deepEqual(seen[1].body,{challengeId:id,code:'654321',remember:false});assert.equal(seen[1].opts.credentials,'include');assert.equal(seen[2].path,'/auth/me');assert(!seen.some(x=>x.path==='/customers/me'));assert.equal((await c.enroll('Test')).membershipStatus,'ACTIVE');assert.deepEqual(seen.at(-1).body,{fullName:'Test',consent:true});await c.updateProfile('New','test@example.test');assert.equal(seen.at(-1).opts.method,'PATCH');assert.equal(seen.at(-1).opts.headers.Authorization,'Bearer access-test');await c.logout();assert.equal(seen.at(-1).path,'/auth/logout');assert.equal(seen.at(-1).opts.credentials,'include');});
test('restore obtains CSRF and rotates CUSTOMER cookie once for simultaneous callers',async()=>{const {c,seen}=fixture(member);const [a,b]=await Promise.all([c.restore(),c.restore()]);assert.equal(a.id,b.id);assert.deepEqual(seen.filter(x=>x.path==='/auth/refresh').map(x=>x.body),[{kind:'CUSTOMER'}]);assert.equal(seen[1].opts.headers['X-CSRF-Token'],'csrf-test');assert.equal(seen[1].opts.credentials,'include');assert.equal(seen.at(-1).path,'/customers/me');});
test('no cookie is genuine guest; network errors do not silently become guest',async()=>{const c=createCustomerClient(base,async()=>json({error:{code:'AUTH_UNAUTHORIZED',message:'no cookie'}},401));assert.equal(await c.restore(),null);const broken=createCustomerClient(base,async()=>{throw Error('offline')});await assert.rejects(()=>broken.restore(),/offline/);});
test('orders, exact tabs and cancel requests; payment list/create/poll/cancel uses bearer and idempotency key',async()=>{const {c,seen}=fixture();await c.verifyOtp(id,'654321',false);await c.orders('COMPLETED',2);assert.equal(seen.at(-1).path,'/customers/me/orders?tab=COMPLETED&page=2&pageSize=10');await c.order(id);await c.cancelOrder(id,'Đặt nhầm chi nhánh');assert.deepEqual(seen.at(-1).body,{reason:'Đặt nhầm chi nhánh'});await c.payments(id);await c.createPayment(id,'MOMO',key);assert.equal(seen.at(-1).opts.headers['Idempotency-Key'],key);assert.deepEqual(seen.at(-1).body,{method:'MOMO'});await c.payment(id);await c.cancelPayment(id);assert.equal(seen.at(-1).path,'/payments/'+id+'/cancel');assert(seen.slice(2).every(x=>x.opts.headers.Authorization==='Bearer access-test'));});
test('quote and order attach customer bearer only when authenticated; no phone lookup impersonation',async()=>{const seen=[];const api=createLiveApi(base,async(url,opts)=>{seen.push(opts);return response({});});const quote={branchId:id,channel:'ONLINE',lines:[]};await api.quote(quote,undefined,'customer-token');await api.quote(quote);await api.createOrder({branchId:id,lines:[],recipient:{name:'T',phone:'0900001234',address:'Test address'},note:'',paymentMethod:'COD',expectedTotalVnd:100},key,'customer-token');assert.equal(seen[0].headers.Authorization,'Bearer customer-token');assert(!seen[1].headers.Authorization);assert(!('customerPhone' in JSON.parse(seen[0].body)));assert.equal(seen[2].headers['Idempotency-Key'],key);});
test('live pending binds account and method, blocks changed identity without storing recipient',async()=>{let m=new Map();Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}});const input={branchId:id,lines:[],recipient:{name:'Private',phone:'0900001234',address:'Private address'},note:'private',paymentMethod:'MOMO',expectedTotalVnd:100};const first=await preparePending(base,input,id);assert.equal((await preparePending(base,input,id)).key,first.key);await assert.rejects(()=>preparePending(base,input,''));await assert.rejects(()=>preparePending(base,{...input,paymentMethod:'COD'},id));assert(!JSON.stringify([...m.values()]).includes('Private'));clearPending(base);});

test('OTP resend waits 60 seconds after success, same phone shared across routes, different number allowed',async()=>{
 let now=100000,calls=0;
 const c=createCustomerClient(base,async()=>{calls++;return response({challengeId:id,expiresIn:300,purpose:'LOGIN',resendAfterSeconds:60},202);},()=>now);
 await c.requestOtp('0900001234');
 assert.deepEqual(c.otpWait('send','0900001234'),{seconds:60,limited:false,exact:true});
 await assert.rejects(()=>c.requestOtp('0900001234'),e=>e.status===429);assert.equal(calls,1);
 await c.requestOtp('0900001235');assert.equal(calls,2);
 now+=59000;assert.equal(c.otpWait('send','0900001234').seconds,1);
 now+=1000;assert.equal(c.otpWait('send','0900001234').seconds,0);await c.requestOtp('0900001234');assert.equal(calls,3);
});
test('429 uses exact JSON retry metadata, falling back to Retry-After or 60 seconds',async()=>{
 for(const [details,header,expected,exact] of [[{retryAfterSeconds:1721},'60',1721,true],[undefined,'90',90,false],[undefined,null,60,false]]){
  let hits=0,now=222000;
  const c=createCustomerClient(base,async()=>{hits++;return new Response(JSON.stringify({error:{code:'AUTH_RATE_LIMITED',message:'wait',details}}),{status:429,headers:{'Content-Type':'application/json',...(header?{'Retry-After':header}:{})}});},()=>now);
  await assert.rejects(()=>c.requestOtp(p.phone),e=>e.status===429&&e.retrySeconds===expected);
  assert.deepEqual(c.otpWait('send',p.phone),{seconds:expected,limited:true,exact});
  await assert.rejects(()=>c.requestOtp(p.phone),e=>e.status===429);assert.equal(hits,1);
  now+=expected*1000;assert.equal(c.otpWait('send',p.phone).seconds,0);
 }
});
test('a verification 429 does not invalidate the issued challenge or prevent requesting later',async()=>{
 let now=300000,calls=[];
 const c=createCustomerClient(base,async(url)=>{calls.push(url);if(url.endsWith('/request'))return response({challengeId:id,expiresIn:300,purpose:'LOGIN',resendAfterSeconds:60},202);return new Response(JSON.stringify({error:{code:'AUTH_RATE_LIMITED',message:'wait'}}),{status:429,headers:{'Retry-After':'60'}});},()=>now);
 await c.requestOtp(p.phone);
 await assert.rejects(()=>c.verifyOtp(id,'654321',false),e=>e.status===429);
 assert.equal(c.otpWait('verify').seconds,60);
 await assert.rejects(()=>c.verifyOtp(id,'654321',false),e=>e.status===429);
 assert.equal(calls.length,2);now+=60000;assert.equal(c.otpWait('verify').seconds,0);
});
test('fixed OTP code is forwarded unchanged to BE; no frontend bypass',async()=>{
 const {c,seen}=fixture();await c.requestOtp(p.phone);await c.verifyOtp(id,'012345',false);assert.equal(seen.find(x=>x.path==='/customers/otp/verify').body.code,'012345');
});

test('lookup must never grant membership even for an active phone; login and restored identity require explicit intent',async()=>{
 const guest=fixture(),active=fixture(member);
 const verifiedGuest=await guest.c.verifyOtp(id,'654321',false);
 const verifiedActive=await active.c.verifyOtp(id,'654321',false);
 assert.equal(memberIntentId(verifiedGuest,'lookup'),'');
 assert.equal(memberIntentId(verifiedGuest,'member'),'');
 assert.equal(memberIntentId(verifiedActive,'lookup'),'');
 assert.equal(hasMemberSession(verifiedGuest,id),false);
 assert.equal(hasMemberSession(verifiedActive,''),false);
 assert.equal(hasMemberSession(verifiedActive,key),false);
 assert.equal(hasMemberSession(verifiedActive,memberIntentId(verifiedActive,'member')),true);
 assert.equal(hasMemberSession(null,id),false);
 const enrolled=await guest.c.enroll('Test');
 assert.equal(hasMemberSession(enrolled,memberIntentId(enrolled,'member')),true);
});
test('only documented cancellation reasons are translated, without guessing',()=>{
 assert.match(cancellationLabel('CONFIRMATION_TIMEOUT'),/chưa xác nhận/);
 assert.match(cancellationLabel('PAYMENT_EXPIRED'),/quá hạn thanh toán/);
 assert.equal(cancellationLabel('OTHER'),'');
 assert.equal(cancellationLabel(null),'');
});

test('isolated phone lookup never changes member cookie, bearer or profile; every order call uses the lookup bearer',async()=>{
 const memberA={...member,phone:'0900001234'};
 const guestB={...p,id:key,phone:'0900005678'};
 const seen=[];let cookie='',now=1000000;
 const fetcher=async(url,opts)=>{
  const path=url.slice(base.length),body=opts.body?JSON.parse(opts.body):undefined,token=opts.headers.Authorization?.replace('Bearer ','');
  seen.push({path,opts,body,token});
  if(path==='/customers/otp/verify'){
   const identity=body.challengeId===id?'a':'b';
   // Simulates browser Fetch credential behavior: only include accepts Set-Cookie.
   if(opts.credentials==='include')cookie=identity;
   return response({...credentials,accessToken:identity,expiresIn:900,scope:identity==='a'?'FULL':'LOOKUP'});
  }
  if(path==='/auth/csrf?kind=CUSTOMER'){assert.equal(cookie,'a');return response({csrfToken:'csrf-test'});}
  if(path==='/auth/refresh'){assert.equal(cookie,'a');return response({...credentials,accessToken:cookie});}
  if(path==='/auth/me')return response({...token==='a'?memberA:guestB,kind:'CUSTOMER',sessionScope:token==='a'?'FULL':'LOOKUP'});
  if(path==='/customers/me')return response(memberA);
  if(path.includes('/orders?'))return json({data:[{code:token==='a'?'ORDER-A':'ORDER-B'}],meta:{total:1}});
  if(path.includes('/cancel-requests'))return response({id});
  if(path.includes('/customers/me/orders/'))return response({id,code:token==='b'?'ORDER-B':'ORDER-A'});
  if(path==='/auth/logout'){if(opts.credentials==='include')cookie='';return new Response(null,{status:204});}
  throw Error('Unexpected '+path);
 };
 const account=createCustomerClient(base,fetcher,()=>now);
 const lookup=createCustomerClient(base,fetcher,()=>now,'lookup');
 assert.equal((await account.verifyOtp(id,'123456',true)).id,memberA.id);
 assert.equal(cookie,'a');
 const before=seen.length;
 assert.equal((await lookup.verifyOtp(key,'123456',true)).id,guestB.id);
 assert.equal(cookie,'a');assert.equal(seen[before].opts.credentials,'omit');assert.equal(seen[before].body.remember,false);
 assert.equal((await lookup.orders('ACTIVE')).data[0].code,'ORDER-B');
 assert.equal((await lookup.order(id)).code,'ORDER-B');
 await lookup.cancelOrder(id,'Lý do hủy thử');
 assert.equal(await account.access(),'a');
 assert.equal((await account.me()).id,memberA.id);
 assert.equal((await account.orders('ACTIVE')).data[0].code,'ORDER-A');
 // Lookup cannot invoke enrollment or edit an account profile.
 await assert.rejects(()=>lookup.enroll('Wrong'),/Phiên tra cứu/);
 await assert.rejects(()=>lookup.updateProfile({fullName:'Wrong',email:null}),/Phiên tra cứu/);
 assert.equal(await lookup.access(),'b');
 assert(seen.filter(x=>x.token==='b').every(x=>x.opts.credentials==='omit'));
 lookup.discardLookup();
 await assert.rejects(()=>lookup.access(),e=>e.code==='LOOKUP_EXPIRED');
 assert.equal(cookie,'a');assert.equal((await account.me()).id,memberA.id);
 assert(seen.some(x=>x.path==='/auth/logout'&&x.token==='b'&&x.opts.credentials==='omit'));
 const restored=createCustomerClient(base,fetcher,()=>now);
 assert.equal((await restored.restore()).id,memberA.id);
});
test('lookup expires without touching refresh cookie or falling back to the member',async()=>{
 let now=10,refreshes=0;
 const c=createCustomerClient(base,async(url,opts)=>{
  const path=url.slice(base.length);
  assert.equal(opts.credentials,'omit');
  if(path==='/customers/otp/verify')return response({...credentials,expiresIn:2,scope:'LOOKUP'});
  if(path==='/auth/me')return response({...p,kind:'CUSTOMER',sessionScope:'LOOKUP'});
  if(path.startsWith('/auth/csrf')||path==='/auth/refresh')refreshes++;
  throw Error('Unexpected '+path);
 },()=>now,'lookup');
 await c.verifyOtp(id,'123456',false);
 assert.equal(c.lookupExpiresAt(),2010);
 now=2011;await assert.rejects(()=>c.orders('ACTIVE'),e=>e.code==='LOOKUP_EXPIRED');
 assert.equal(await c.restore(),null);assert.equal(refreshes,0);
});
test('discard while verification is in flight does not recreate the old lookup session',async()=>{
 let resolveResponse;
 const pending=new Promise(resolve=>{resolveResponse=resolve});
 const calls=[];
 const c=createCustomerClient(base,async(url,opts)=>{
  const path=url.slice(base.length);calls.push({path,opts});
  if(path==='/customers/otp/verify')return await pending;
  if(path==='/auth/logout')return new Response(null,{status:204});
  throw Error('Unexpected '+path);
 },Date.now,'lookup');
 const verifying=c.verifyOtp(id,'123456',false);
 c.discardLookup();resolveResponse(response({...credentials,scope:'LOOKUP'}));
 await assert.rejects(()=>verifying,e=>e.code==='LOOKUP_EXPIRED');
 await assert.rejects(()=>c.access(),e=>e.code==='LOOKUP_EXPIRED');
 assert(calls.some(x=>x.path==='/auth/logout'&&x.opts.credentials==='omit'));
 assert(!calls.some(x=>x.path==='/auth/me'));
});
