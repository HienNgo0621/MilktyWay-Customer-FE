import {apiBase,ApiError,isUuid,type ServerOrder} from './liveApi';
export type CustomerProfile={id:string;phone:string;fullName:string|null;email:string|null;verifiedAt:string|null;joinedAt:string|null;membershipStatus:'ACTIVE'|'NONE'};
// UI-only membership intent: a verified customer profile is not itself a member login.
export function hasMemberSession(profile:CustomerProfile|null,memberId:string|null|undefined){
 return !!profile&&profile.membershipStatus==='ACTIVE'&&profile.id===memberId;
}
export function memberIntentId(profile:CustomerProfile,intent:'lookup'|'member'){
 return intent==='member'&&profile.membershipStatus==='ACTIVE'?profile.id:'';
}
export function cancellationLabel(reason:string|null|undefined){
 return reason==='CONFIRMATION_TIMEOUT'?'Hệ thống tự hủy vì cửa hàng chưa xác nhận đúng hạn.'
 :reason==='PAYMENT_EXPIRED'?'Hệ thống tự hủy vì đã quá hạn thanh toán.':'';
}
export type Credentials={accessToken:string;tokenType:'Bearer';expiresIn:number;csrfToken:string;sessionKind:'CUSTOMER'};
export type OrderTab='ACTIVE'|'COMPLETED'|'CANCELLED';
export type OrderSummary={id:string;code:string;branch:{id:string;name:string};status:string;paymentMethod:string;paymentStatus:string;totalVnd:number;itemCount:number;firstItemName:string|null;createdAt:string;hasPendingCancelRequest:boolean};
export type CustomerOrder=Omit<ServerOrder,'channel'|'paymentMethod'|'timeline'> & {timeline:(Omit<ServerOrder['timeline'][number],'note'>&{reason?:string|null;actorType?:string;note?:string|null})[];channel:'ONLINE'|'COUNTER'|'TAKEAWAY';paymentMethod:string;canRequestCancel:boolean;paymentDueAt?:string|null;cancelRequest?:{id:string;status:'PENDING'|'APPROVED'|'REJECTED';reason:string;createdAt:string;reviewNote?:string|null}|null};
export type Payment={id:string;orderId:string;method:string;status:string;amountVnd:number;expiresAt:string|null;simulated:boolean;checkoutUrl:string|null;qrContent:string|null;qrDataUrl?:string|null;failureReason?:string|null};
type Envelope<T>={data:T;meta?:{page:number;pageSize:number;total:number;counts?:Record<OrderTab,number>}};
export const isUnauthorized=(e:unknown)=>e instanceof ApiError&&e.status===401;
export function validateProfile(p:CustomerProfile){if(!p||!isUuid(p.id)||!/^0\d{9}$/.test(p.phone)||!['NONE','ACTIVE'].includes(p.membershipStatus))throw Error('Hồ sơ Backend không hợp lệ.');return p;}
export type OtpAction='send'|'verify';
export type OtpWait={seconds:number;limited:boolean;exact:boolean};
const NO_WAIT:OtpWait={seconds:0,limited:false,exact:false};
const secondsValue=(raw:unknown):number|null=>{
 const value=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw.trim())?Number(raw):NaN;
 return Number.isFinite(value)&&value>=0&&value<=86400?Math.ceil(value):null;
};
function retryAfter(details:unknown,header:string|null,now:number){
 const explicit=details&&typeof details==='object'&&'retryAfterSeconds' in details?secondsValue(details.retryAfterSeconds):null;
 if(explicit!==null)return {seconds:Math.max(1,explicit),exact:true};
 const value=secondsValue(header);
 if(value!==null)return {seconds:Math.max(1,value),exact:false};
 const date=header?Date.parse(header):NaN;
 if(Number.isFinite(date))return {seconds:Math.max(1,Math.min(86400,Math.ceil((date-now)/1000))),exact:false};
 return {seconds:60,exact:false};
}
export class CustomerRateLimitError extends ApiError {
 constructor(code:string,message:string,details:unknown,requestId:string|undefined,public retrySeconds:number,public exact:boolean){super(429,code,message,details,requestId);}
}
// Lookup mode never sends/accepts refresh cookies and never refreshes from the account cookie.
export function createCustomerClient(baseInput:string|undefined,fetcher:typeof fetch=fetch,clock:()=>number=Date.now,mode:'account'|'lookup'='account'){
 const lookupOnly=mode==='lookup';
 const lookupExpired=()=>new ApiError(401,'LOOKUP_EXPIRED','Phiên tra cứu hết hạn. Vui lòng xác thực lại số điện thoại.');
 const accountOnly=()=>{if(lookupOnly)throw Error('Phiên tra cứu không dùng để quản lý hồ sơ hội viên.');};
 const otpWaits=new Map<string,{until:number;limited:boolean;exact:boolean}>();
 const otpKey=(kind:OtpAction,phone='')=>kind==='verify'?'verify':'send:'+phone;
 function otpWait(kind:OtpAction,phone=''):OtpWait{
   const key=otpKey(kind,phone),wait=otpWaits.get(key);
   if(!wait)return NO_WAIT;
   const seconds=Math.ceil((wait.until-clock())/1000);
   if(seconds<=0){otpWaits.delete(key);return NO_WAIT;}
   return {seconds,limited:wait.limited,exact:wait.exact};
 }
 function setOtpWait(kind:OtpAction,phone:string,seconds:number,limited:boolean,exact:boolean){
   otpWaits.set(otpKey(kind,phone),{until:clock()+seconds*1000,limited,exact});
 }
 function checkOtpWait(kind:OtpAction,phone=''){
   const wait=otpWait(kind,phone);
   if(wait.seconds)throw new CustomerRateLimitError('AUTH_OTP_COOLDOWN','Chưa tới thời gian thử lại.',undefined,undefined,wait.seconds,wait.exact);
 }
 function rememberOtpLimit(kind:OtpAction,phone:string,e:unknown){
   if(e instanceof CustomerRateLimitError)setOtpWait(kind,phone,e.retrySeconds,true,e.exact);
 }

 let credential:Credentials|null=null,expiry=0,refreshing:Promise<string>|null=null,lookupGeneration=0;
 async function request<T>(path:string,opts:{method?:'GET'|'POST'|'PATCH';body?:unknown;token?:string;csrf?:string;cookies?:boolean;key?:string;signal?:AbortSignal}={}):Promise<Envelope<T>>{
  const controller=new AbortController();const cancel=()=>controller.abort(); if(opts.signal?.aborted)cancel();opts.signal?.addEventListener('abort',cancel,{once:true});const timer=setTimeout(cancel,15000);
  try{const res=await fetcher(apiBase(baseInput)+path,{method:opts.method??'GET',signal:controller.signal,credentials:opts.cookies?'include':'omit',cache:'no-store',headers:{Accept:'application/json','X-Requested-With':'MilktyWay',...(opts.body===undefined?{}:{'Content-Type':'application/json'}),...(opts.token?{Authorization:'Bearer '+opts.token}:{}),...(opts.csrf?{'X-CSRF-Token':opts.csrf}:{}),...(opts.key?{'Idempotency-Key':opts.key}:{})},...(opts.body===undefined?{}:{body:JSON.stringify(opts.body)})});
   if(res.status===204)return {data:undefined as T};const json=await res.json().catch(()=>null);if(res.status===429){const wait=retryAfter(json?.error?.details,res.headers.get('Retry-After'),clock());throw new CustomerRateLimitError(json?.error?.code??'HTTP_ERROR',json?.error?.message??'HTTP 429',json?.error?.details,json?.error?.requestId,wait.seconds,wait.exact);}if(!res.ok)throw new ApiError(res.status,json?.error?.code??'HTTP_ERROR',json?.error?.message??`HTTP ${res.status}`,json?.error?.details,json?.error?.requestId);if(!json||!Object.prototype.hasOwnProperty.call(json,'data'))throw Error('Phản hồi Backend không đúng định dạng.');return json;
  }finally{clearTimeout(timer);opts.signal?.removeEventListener('abort',cancel);}
 }
 function accept(c:Credentials){if(c?.sessionKind!=='CUSTOMER'||c.tokenType!=='Bearer'||!c.accessToken||!c.csrfToken||!Number.isFinite(c.expiresIn)||c.expiresIn<=0)throw Error('Phiên xác thực Customer không hợp lệ.');credential=c;expiry=clock()+c.expiresIn*1000;return c.accessToken;}
 const clear=()=>{credential=null;expiry=0;};
 // Logout on the isolated bearer only; credentials:omit also ignores the BE clearCookie.
 async function revokeLookupToken(token:string){try{await request<void>('/auth/logout',{method:'POST',token});}catch{/* expired/offline: local capability is already discarded */}}
 function discardLookup(){
   if(!lookupOnly)return;
   ++lookupGeneration;
   const token=credential?.accessToken;clear();
   if(token)void revokeLookupToken(token);
 }
 async function refresh(){if(lookupOnly)throw lookupExpired();if(refreshing)return refreshing;refreshing=(async()=>{try{const csrf=credential?.csrfToken??(await request<{csrfToken:string}>('/auth/csrf?kind=CUSTOMER',{cookies:true})).data.csrfToken;return accept((await request<Credentials>('/auth/refresh',{method:'POST',body:{kind:'CUSTOMER'},csrf,cookies:true})).data);}catch(e){clear();throw e;}})();try{return await refreshing;}finally{refreshing=null;}}
 async function access(){
   if(lookupOnly){if(credential&&clock()<expiry)return credential.accessToken;clear();throw lookupExpired();}
   return credential&&clock()<expiry-30000?credential.accessToken:refresh();
 }
 async function authenticated<T>(path:string,opts:Parameters<typeof request>[1]={}){const token=await access();try{return await request<T>(path,{...opts,token});}catch(e){if(isUnauthorized(e)&&credential?.accessToken===token){clear();}throw e;}}
 async function me(){const p=validateProfile((await authenticated<CustomerProfile&{kind:string}>('/auth/me')).data);if(!lookupOnly&&p.membershipStatus==='ACTIVE')return validateProfile((await authenticated<CustomerProfile>('/customers/me')).data);return p;}
 let restoring:Promise<CustomerProfile|null>|null=null;
 return {
  otpWait,discardLookup,lookupExpiresAt:()=>lookupOnly?expiry:0,
  requestOtp:async(phone:string)=>{
   checkOtpWait('send',phone);
   try{
    const result=(await request<{challengeId:string;expiresIn:number;resendAfterSeconds?:number}>('/customers/otp/request',{method:'POST',body:{phone}})).data;
    setOtpWait('send',phone,secondsValue(result?.resendAfterSeconds)??60,false,true);
    return result;
   }catch(e){rememberOtpLimit('send',phone,e);throw e;}
  },
  verifyOtp:async(challengeId:string,code:string,remember:boolean)=>{
   checkOtpWait('verify');
   const generation=lookupGeneration;
   try{
    const response=(await request<Credentials>('/customers/otp/verify',{method:'POST',cookies:!lookupOnly,body:{challengeId,code,remember:lookupOnly?false:remember}})).data;
    if(lookupOnly&&generation!==lookupGeneration){if(response?.accessToken)void revokeLookupToken(response.accessToken);throw lookupExpired();}
    accept(response);
    const profile=await me();
    if(lookupOnly&&generation!==lookupGeneration)throw lookupExpired();
    return profile;
   }catch(e){if(lookupOnly&&generation===lookupGeneration)discardLookup();rememberOtpLimit('verify','',e);throw e;}
  },
  restore:()=>{if(!restoring)restoring=(async()=>{try{await access();return await me();}catch(e){if(isUnauthorized(e))return null;throw e;}})().finally(()=>{restoring=null;});return restoring;},
  access,me,
  enroll:async(fullName:string)=>{accountOnly();return validateProfile((await authenticated<CustomerProfile>('/customers/membership',{method:'POST',body:{fullName,consent:true}})).data);},
  updateProfile:async(patch:{fullName:string;email:string|null})=>{accountOnly();return validateProfile((await authenticated<CustomerProfile>('/customers/me',{method:'PATCH',body:patch})).data);},
  logout:async()=>{if(lookupOnly){discardLookup();return;}try{await authenticated<void>('/auth/logout',{method:'POST',cookies:true});}catch(e){if(!isUnauthorized(e))throw e;try{await refresh();}catch(next){if(isUnauthorized(next)){clear();return;}throw next;}await authenticated<void>('/auth/logout',{method:'POST',cookies:true});}clear();},
  orders:async(tab:OrderTab,page=1,signal?:AbortSignal)=>authenticated<OrderSummary[]>(`/customers/me/orders?tab=${tab}&page=${page}&pageSize=10`,{signal}),
  order:async(id:string,signal?:AbortSignal)=>(await authenticated<CustomerOrder>('/customers/me/orders/'+encodeURIComponent(id),{signal})).data,
  cancelOrder:async(id:string,reason:string)=>(await authenticated<CustomerOrder>('/customers/me/orders/'+encodeURIComponent(id)+'/cancel-requests',{method:'POST',body:{reason}})).data,
  payments:async(id:string)=>(await authenticated<Payment[]>('/orders/'+encodeURIComponent(id)+'/payments')).data,
  payment:async(id:string)=>(await authenticated<Payment>('/payments/'+encodeURIComponent(id))).data,
  createPayment:async(id:string,method:'MOMO'|'BANK_TRANSFER',key:string)=>(await authenticated<Payment>('/orders/'+encodeURIComponent(id)+'/payments',{method:'POST',body:{method},key})).data,
  cancelPayment:async(id:string)=>(await authenticated<Payment>('/payments/'+encodeURIComponent(id)+'/cancel',{method:'POST'})).data,
 };
}
export type CustomerClient=ReturnType<typeof createCustomerClient>;
