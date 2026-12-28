import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState,type ReactNode,type FormEvent} from 'react';
import {Link,NavLink,Navigate,useLocation,useNavigate} from 'react-router-dom';
import {UserRound,ReceiptText,MapPin,Heart,HelpCircle,LogOut,ChevronRight,Search,Pencil,Save,X,RefreshCw} from 'lucide-react';
import {AccountValueProvider,type Account} from './AccountContext';
import {useLivePreferences} from './useLivePreferences';
import {apiUrl} from '../services/mode';
import {createCustomerClient,hasMemberSession,memberIntentId,cancellationLabel,type CustomerClient,type CustomerProfile,type OrderTab,type OrderSummary,type CustomerOrder,type Payment} from '../services/customerApi';
import {apiBase,ApiError,messageOf,isUuid,type QuoteMember} from '../services/liveApi';
import {normalizePhone} from '../services/policy';
import {orderAmounts,orderLineAmount,validateOrderAmounts,refundTotalFromPayments} from '../services/orderAmounts';
import {money,memberTierLabels,type Product} from '../data';
import {AccountAddresses} from './AccountPages';
import {LiveFavoriteList,LoyaltyCard} from './LiveAccountExtras';

export const paymentTestEnabled=import.meta.env.DEV&&import.meta.env.VITE_CUSTOMER_PAYMENT_TEST==='true';
export type ComplaintDraft={owner:string;selected:OrderSummary|null;category:import('../services/accountApiTypes').ComplaintCategory;content:string};
type State={status:'loading'|'guest'|'signed'|'error';profile:CustomerProfile|null;memberId:string;error:string};
type Auth=State & {complaintDraft:{current:ComplaintDraft|null};isMemberSession:boolean;client:CustomerClient;restore:()=>Promise<void>;verify:(challengeId:string,code:string,remember:boolean,intent:'lookup'|'member')=>Promise<CustomerProfile>;enroll:(name:string)=>Promise<void>;updateProfile:(name:string,email:string)=>Promise<void>;logout:()=>Promise<void>};
const Context=createContext<Auth|null>(null);
export function useLiveAuth(){const value=useContext(Context);if(!value)throw Error('Missing LiveAuthProvider');return value;}
const initialState:State={status:'loading',profile:null,memberId:'',error:''};
// Stores only an explicit member-login marker, never the OTP, phone or credential.
const memberMarker='milktyway.customer.member-intent.v1:'+String(apiUrl??'');
function readMemberMarker(){
 try{return sessionStorage.getItem(memberMarker)||localStorage.getItem(memberMarker)||'';}catch{return '';}
}
function writeMemberMarker(id:string,remember=false){
 try{sessionStorage.removeItem(memberMarker);if(id&&!remember)sessionStorage.setItem(memberMarker,id);}catch{/* memory remains valid */}
 try{localStorage.removeItem(memberMarker);if(id&&remember)localStorage.setItem(memberMarker,id);}catch{/* memory remains valid */}
}
export function LiveAuthProvider({children}:{children:ReactNode}){
 const [client]=useState(()=>createCustomerClient(apiUrl));
 const [state,setState]=useState<State>(initialState);
 const alive=useRef(true), operation=useRef(0),rememberEnrollment=useRef(false);
 const currentState=useRef(state);currentState.current=state;const complaintDraft=useRef<ComplaintDraft|null>(null);
 const signed=(p:CustomerProfile|null,memberId='')=>{if(alive.current)setState({status:p?'signed':'guest',profile:p,memberId:hasMemberSession(p,memberId)?memberId:'',error:''});};
 async function restore(){
   const seq=++operation.current,previous=currentState.current;
   // Do not unmount a member's active form while checking a session.
   if(!hasMemberSession(previous.profile,previous.memberId))setState(initialState);
   try{const p=await client.restore();if(seq!==operation.current||!alive.current)return;
     const marker=readMemberMarker();
     if(hasMemberSession(previous.profile,previous.memberId)&&p&&p.id!==previous.profile?.id){complaintDraft.current=null;writeMemberMarker('');signed(p,'');return;}
     if(hasMemberSession(previous.profile,previous.memberId)&&!hasMemberSession(p,marker)){
       setState(old=>({...old,error:'Phiên đăng nhập đã hết hạn hoặc thay đổi. Vui lòng đăng nhập lại.'}));return;
     }
     if(!hasMemberSession(p,marker))writeMemberMarker('');signed(p,marker);
   }catch(e){if(seq===operation.current&&alive.current)setState(old=>hasMemberSession(old.profile,old.memberId)?{...old,error:errorText(e)}:{status:'error',profile:null,memberId:'',error:messageOf(e)});}
 }
 useEffect(()=>{alive.current=true;void restore();return()=>{alive.current=false;};},[]);
 const isMemberSession=hasMemberSession(state.profile,state.memberId);
 useEffect(()=>{
   if(!isMemberSession)return;
   let active=true,lastActivity=Date.now();
   const activity=()=>{lastActivity=Date.now();};
   const check=()=>{if(document.visibilityState!=='visible'||Date.now()-lastActivity>120000)return;void client.access().then(()=>{if(active)setState(old=>old.error?{...old,error:''}:old);}).catch(e=>{if(active)setState(old=>({...old,error:errorText(e)}));});};
   const events=['pointerdown','keydown','input'] as const;events.forEach(event=>document.addEventListener(event,activity,{passive:true}));
   const timer=window.setInterval(check,15000);
   return()=>{active=false;window.clearInterval(timer);events.forEach(event=>document.removeEventListener(event,activity));};
 },[client,isMemberSession,state.memberId]);
 const owner=isMemberSession?state.profile!.id:'';const livePreferences=useLivePreferences(client,owner);const preferences=livePreferences.preferences;
 async function verify(challengeId:string,code:string,remember:boolean,intent:'lookup'|'member'){
   if(intent!=='member')throw Error('Tra cứu phải dùng phiên LOOKUP riêng.');
   const seq=++operation.current;
   const p=await client.verifyOtp(challengeId,code,intent==='member'&&remember);
   if(seq!==operation.current)throw Error('Phiên xác thực đã thay đổi. Vui lòng thử lại.');
   const memberId=memberIntentId(p,intent);rememberEnrollment.current=intent==='member'&&remember;
   if(complaintDraft.current?.owner!==p.id)complaintDraft.current=null;writeMemberMarker(memberId,remember);signed(p,memberId);return p;
 }
 async function enroll(name:string){
   if(!state.profile||state.profile.membershipStatus!=='NONE')throw Error('Cần xác thực số điện thoại chưa đăng ký hội viên.');
   const p=await client.enroll(name);
   if(p.membershipStatus!=='ACTIVE'||p.id!==state.profile.id)throw Error('Backend chưa xác nhận đăng ký hội viên.');
   writeMemberMarker(p.id,rememberEnrollment.current);signed(p,p.id);
 }
 async function updateProfile(name:string,email:string){
   if(!isMemberSession)throw Error('Vui lòng đăng nhập hội viên.');
   const seq=operation.current,p=await client.updateProfile({fullName:name,email:email||null});
   if(seq!==operation.current||p.id!==state.profile?.id)throw Error('Phiên hội viên đã thay đổi.');
   signed(p,state.memberId);
 }
 async function logout(){await client.logout();++operation.current;rememberEnrollment.current=false;complaintDraft.current=null;writeMemberMarker('');signed(null);}
 const update=()=>{throw Error('Dùng API sổ địa chỉ và yêu thích.');};
 // Live identity and preferences are separate from the legacy demo MemberProfile.
 const account:Account={phone:isMemberSession?state.profile!.phone:'',displayName:isMemberSession?state.profile!.fullName??'':'',member:null,preferences,livePreferences,login:()=>{throw Error('Dùng xác thực OTP Backend.')},logout:()=>{void logout().catch(()=>{})},update,toggleFavorite:()=>{throw Error('Dùng API yêu thích.');},saveProfile:()=>{throw Error('Dùng API hồ sơ.') }};
 return <Context.Provider value={{...state,complaintDraft,isMemberSession,client,restore,verify,enroll,updateProfile,logout}}><AccountValueProvider value={account}>{children}</AccountValueProvider></Context.Provider>;
}
function safeReturn(raw:string|null){return raw&&/^\/(?:account(?:\/(?:orders|addresses|favorites|support|complaints|loyalty))?|tra-cuu|checkout|cart|menu)?$/.test(raw)?raw:'/account';}
function errorText(e:unknown){if(e instanceof ApiError){if(e.code==='AUTH_INVALID_OTP')return 'Mã OTP không đúng hoặc đã hết hạn.';if(e.status===429)return 'Backend đang giới hạn yêu cầu. Hãy chờ ít nhất 60 giây hoặc theo thời gian hệ thống thông báo.';if(e.code==='LOOKUP_EXPIRED')return 'Phiên tra cứu đã hết hạn. Vui lòng xác thực lại số điện thoại.';if(e.code==='AUTH_REFRESH_REPLAY')return 'Backend đã thu hồi phiên đăng nhập vì refresh token được dùng lại. Vui lòng đăng nhập lại.';if(e.status===401)return 'Phiên xác thực hết hạn. Vui lòng kiểm tra phiên hoặc đăng nhập lại.';}return messageOf(e);}
function otpClock(seconds:number){return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
function useOtpWait(client:CustomerClient,action:'send'|'verify',phone=''){
 const normalized=action==='send'?normalizePhone(phone):'';
 const [,setSnapshot]=useState(()=>client.otpWait(action,normalized));
 useEffect(()=>{
   const update=()=>{const next=client.otpWait(action,normalized);setSnapshot(old=>old.seconds===next.seconds&&old.limited===next.limited&&old.exact===next.exact?old:next);};
   update();const timer=window.setInterval(update,250);return()=>window.clearInterval(timer);
 },[client,action,normalized]);
 return client.otpWait(action,normalized);
}
// Independent of resend cooldown: the BE challenge expiry must remain visible in the OTP step.
function useOtpRemaining(deadline:number){
 const [,setSeconds]=useState(0);
 useEffect(()=>{
   if(!deadline)return;
   const update=()=>setSeconds(Math.max(0,Math.ceil((deadline-Date.now())/1000)));
   update();const timer=window.setInterval(update,250);return()=>window.clearInterval(timer);
 },[deadline]);
 return deadline?Math.max(0,Math.ceil((deadline-Date.now())/1000)):0;
}
function OtpChallengeTimers({remaining,wait}:{remaining:number;wait:ReturnType<CustomerClient['otpWait']>}){
 return <div className="otp-timers" aria-label="Thời gian xác thực OTP">
   <div className="otp-timer-row"><span>{remaining>0?'Mã OTP còn hiệu lực':'Mã OTP đã hết hạn'}</span><strong className={remaining===0?'otp-timer-expired':''}>{otpClock(remaining)}</strong></div>
   {wait.seconds>0&&wait.limited&&!wait.exact&&<p className="otp-wait-note">Nếu đã đủ 5 lượt trong một giờ, BE có thể yêu cầu chờ lâu hơn.</p>}
 </div>;
}
function OtpWaitNotice({wait,action}:{wait:ReturnType<CustomerClient['otpWait']>;action:'send'|'verify'}){
 if(!wait.seconds)return null;
 return <p className="otp-wait-note">
   {action==='send'?'Gửi lại mã':'Thử xác thực lại'} sau {wait.limited&&!wait.exact?'ít nhất ':''}<b>{otpClock(wait.seconds)}</b>.
   {action==='send'&&wait.limited&&!wait.exact&&' Nếu đã đủ 5 lượt trong một giờ, bạn có thể phải chờ lâu hơn.'}
 </p>;
}
const isRateLimited=(e:unknown)=>e instanceof ApiError&&e.status===429;
export function AuthStatus(){const auth=useLiveAuth();return <section className="account-panel live-status-panel"><p role="status">{auth.status==='loading'?'Đang kiểm tra phiên đăng nhập…':`Không thể kiểm tra phiên: ${auth.error}`}</p>{auth.status==='error'&&<button className="account-primary" onClick={()=>void auth.restore()}>Thử lại</button>}</section>;}
export function LiveLogin({registration=false}:{registration?:boolean}){
 const auth=useLiveAuth(),nav=useNavigate(),loc=useLocation();const params=new URLSearchParams(loc.search),target=safeReturn(params.get('returnTo')),reauth=params.get('reauth')==='1';
 const [phone,setPhone]=useState(()=>reauth?auth.profile?.phone??'':''),[challenge,setChallenge]=useState(''),[expires,setExpires]=useState(0),[code,setCode]=useState(''),[remember,setRemember]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [name,setName]=useState(''),[consent,setConsent]=useState(false);
 const lock=useRef(false);
 const sendWait=useOtpWait(auth.client,'send',phone),verifyWait=useOtpWait(auth.client,'verify');
 const remaining=useOtpRemaining(challenge?expires:0);
 const enrolling=auth.status==='signed'&&registration&&auth.profile?.membershipStatus==='NONE'&&!auth.isMemberSession;
 if(auth.status==='loading'||auth.status==='error')return <AuthStatus/>;
 if(auth.isMemberSession&&!reauth&&!auth.error)return <Navigate to={target} replace/>;
 async function issueOtp(){
   const p=normalizePhone(phone);if(!p)throw Error('Nhập số điện thoại Việt Nam hợp lệ.');
   const result=await auth.client.requestOtp(p);
   if(!isUuid(result.challengeId)||!Number.isFinite(result.expiresIn)||result.expiresIn<=0)throw Error('Backend không trả mã yêu cầu hợp lệ.');
   setPhone(p);setChallenge(result.challengeId);setExpires(Date.now()+result.expiresIn*1000);setCode('');
 }
 async function resend(){
   if(lock.current||!challenge||enrolling||auth.client.otpWait('send',normalizePhone(phone)).seconds)return;
   lock.current=true;setBusy(true);setError('');
   try{await issueOtp();}catch(e){setError(isRateLimited(e)?'':errorText(e));}finally{lock.current=false;setBusy(false);}
 }
 function changePhone(){setChallenge('');setCode('');setExpires(0);setError('');}
 async function submit(e:FormEvent){e.preventDefault();if(lock.current||(!enrolling&&(challenge?auth.client.otpWait('verify').seconds:auth.client.otpWait('send',normalizePhone(phone)).seconds)))return;lock.current=true;setBusy(true);setError('');try{
   if(enrolling){if(!consent||!name.trim())throw Error('Nhập họ tên và đồng ý đăng ký hội viên.');await auth.enroll(name.trim());nav(target,{replace:true});}
   else if(!challenge){await issueOtp();}
   else{if(Date.now()>expires)throw Error('Mã OTP đã hết hạn. Vui lòng gửi lại.');const p=await auth.verify(challenge,code,remember,'member');if(p.membershipStatus==='ACTIVE')nav(target,{replace:true});else{changePhone();if(!registration)setError('Số điện thoại chưa đăng ký hội viên. Bạn có thể đăng ký hoặc tiếp tục mua hàng không cần tài khoản.');}}
  }catch(e){setError(!enrolling&&isRateLimited(e)?'':errorText(e));}finally{lock.current=false;setBusy(false);}}
 return <section className="mw-account auth-page"><div className="auth-flow">
  <form className="account-panel auth-panel" onSubmit={submit}>
  <div className="auth-avatar"><UserRound size={24}/></div><h1>{enrolling?'Đăng ký hội viên':challenge?'Xác thực số điện thoại':registration?'Đăng ký hội viên':'Đăng nhập'}</h1>
  {enrolling?<><p className="auth-description">Số điện thoại đã xác thực: {auth.profile?.phone}</p><label>Họ tên<input required autoComplete="name" value={name} onChange={e=>setName(e.target.value)} maxLength={120}/></label><label className="account-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/> Tôi đồng ý đăng ký hội viên và lưu thông tin trên hệ thống MilktyWay.</label></>:challenge?<><p className="auth-description">Nhập mã OTP xác thực cho {phone}.</p><label>Mã OTP<input required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,''))}/></label><label className="account-check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Ghi nhớ đăng nhập</label></>:<><p className="auth-description">Xác thực số điện thoại để xem đơn hàng và hồ sơ hội viên.</p><label>Số điện thoại<input required type="tel" autoComplete="tel" inputMode="tel" placeholder="09xxxxxxxx" value={phone} onChange={e=>setPhone(e.target.value)}/></label></>}
  {!enrolling&&challenge&&<><OtpChallengeTimers remaining={remaining} wait={sendWait}/><OtpWaitNotice wait={verifyWait} action="verify"/></>}
  {!enrolling&&!challenge&&<OtpWaitNotice wait={sendWait} action="send"/>}
  {error&&<><p role="alert" className="account-error">{error}</p>{challenge&&<button type="button" className="account-secondary" disabled={busy} onClick={()=>void auth.restore()}>Kiểm tra lại phiên</button>}</>}<button className="account-primary" disabled={busy||(!enrolling&&(challenge?verifyWait.seconds>0||remaining===0:sendWait.seconds>0))}>{busy?'Đang xử lý…':enrolling?'Đăng ký hội viên':challenge?(remaining===0?'Mã OTP hết hạn':verifyWait.seconds?'Thử lại '+otpClock(verifyWait.seconds):'Xác thực'):(sendWait.seconds?'Thử lại '+otpClock(sendWait.seconds):'Gửi mã OTP')}</button>
  {!enrolling&&challenge&&<div className="auth-otp-actions">
   <button type="button" className="otp-text-action" disabled={busy} onClick={changePhone}>Đổi số điện thoại</button>
   <button type="button" className="otp-text-action" disabled={busy||sendWait.seconds>0} onClick={()=>void resend()}>{sendWait.seconds?`Gửi lại mã (${otpClock(sendWait.seconds)})`:'Gửi lại mã'}</button>
  </div>}
  {enrolling?<p className="auth-switch"><Link to="/menu">Đăng ký sau</Link></p>:!challenge&&<p className="auth-switch"><span>{registration?'Đã có tài khoản?':'Chưa có tài khoản?'}</span> <Link to={(registration?'/login':'/register')+'?returnTo='+encodeURIComponent(target)}>{registration?'Đăng nhập':'Đăng ký hội viên'}</Link></p>}
 </form></div></section>;
}
export function LiveAccountLayout({children}:{children:ReactNode}){
 const a=useLiveAuth(),loc=useLocation(),nav=useNavigate();const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 if(a.status==='loading'||a.status==='error')return <AuthStatus/>;
 if(!a.profile||!a.isMemberSession)return <Navigate to={'/login?returnTo='+encodeURIComponent(loc.pathname)} replace/>;
 const menu=[['/account','Cá nhân',UserRound],['/account/orders','Đơn hàng',ReceiptText],['/account/addresses','Địa chỉ',MapPin],['/account/favorites','Yêu thích',Heart],['/account/support','Hỗ trợ',HelpCircle]] as const;
 return <section className="mw-account"><div className="account-heading"><h1>Tài khoản của tôi</h1><p>Xin chào, {a.profile.fullName||a.profile.phone}</p></div><div className="account-layout"><aside className="account-panel account-sidebar"><nav aria-label="Điều hướng tài khoản">{menu.map(([url,label,Icon])=><NavLink key={url} to={url} end={url==='/account'}><Icon size={17}/><span>{label}</span><ChevronRight className="account-chevron" size={14}/></NavLink>)}</nav><button className="account-logout" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await a.logout();nav('/login',{replace:true});}catch(e){setError(errorText(e));}finally{setBusy(false);}}}><LogOut size={17}/> Đăng xuất</button>{error&&<p className="account-error" role="alert">{error}</p>}</aside><div className="account-content">{a.error&&<div className="account-session-notice" role="alert"><p>{a.error}</p><div className="account-actions"><button type="button" className="account-secondary" onClick={()=>void a.restore()}>Kiểm tra lại phiên</button><Link className="account-secondary" to={'/login?returnTo='+encodeURIComponent(loc.pathname)+'&reauth=1'}>Đăng nhập lại</Link></div></div>}{children}</div></div></section>;
}
export function LiveProfile(){const a=useLiveAuth();const p=a.profile;const [editing,setEditing]=useState(false),[name,setName]=useState(''),[email,setEmail]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');if(!p||!a.isMemberSession)return null;
 return <div className="account-profile-grid"><form className="account-panel account-form" onSubmit={async e=>{e.preventDefault();if(!editing||busy)return;setBusy(true);setError('');setNotice('');try{await a.updateProfile(name.trim(),email.trim());setEditing(false);setNotice('Đã lưu thông tin trên hệ thống.');}catch(e){setError(errorText(e));}finally{setBusy(false);}}}><div className="account-section-head"><h2>Thông tin cá nhân</h2>{p.membershipStatus==='ACTIVE'&&<div className="account-actions">{editing?<><button key="save-profile" className="account-icon-button" type="submit" disabled={busy} aria-label="Lưu thay đổi"><Save size={18}/></button><button className="account-icon-button" type="button" disabled={busy} onClick={()=>setEditing(false)} aria-label="Hủy chỉnh sửa"><X size={18}/></button></>:<button key="edit-profile" className="account-icon-button" type="button" aria-label="Chỉnh sửa thông tin" onClick={e=>{e.preventDefault();setName(p.fullName??'');setEmail(p.email??'');setEditing(true);setNotice('');setError('');}}><Pencil size={17}/></button>}</div>}</div>{editing?<><label>Họ tên<input value={name} onChange={e=>setName(e.target.value)} required maxLength={120}/></label><label>Số điện thoại<input readOnly value={p.phone}/></label><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} maxLength={254}/></label></>:<dl className="account-profile-details"><div><dt>Họ tên</dt><dd>{p.fullName||'Chưa cập nhật'}</dd></div><div><dt>Số điện thoại</dt><dd>{p.phone}</dd></div><div><dt>Email</dt><dd>{p.email||'Chưa cập nhật'}</dd></div></dl>}{error&&<p className="account-error" role="alert">{error}</p>}{notice&&<p className="account-success" role="status">{notice}</p>}</form><LoyaltyCard client={a.client}/></div>;
}
export function LiveAddresses(){return <AccountAddresses/>;}
export function LiveFavorites({products,onPick,branchId}:{products:Product[];onPick:(p:Product)=>void;branchId?:string}){const a=useLiveAuth();return <LiveFavoriteList client={a.client} branchId={branchId} products={products} onPick={onPick}/>;}
export const orderStatusLabel=(s:string)=>({AWAITING_PAYMENT:'Chờ thanh toán',PENDING_CONFIRMATION:'Chờ cửa hàng xác nhận',CONFIRMED:'Đã xác nhận',PREPARING:'Đang pha chế',READY:'Đã pha chế xong',DELIVERING:'Đang giao hàng',COMPLETED:'Đã hoàn tất',CANCELLED:'Đã hủy'} as Record<string,string>)[s]??s;
export const paymentStatusLabel=(s:string)=>({UNPAID:'Chưa thanh toán',PAID:'Đã thanh toán',VOIDED:'Đã hủy khoản thu',PARTIALLY_REFUNDED:'Đã hoàn một phần',REFUNDED:'Đã hoàn tiền',PENDING:'Đang chờ',SUCCEEDED:'Thành công',FAILED:'Thất bại',CANCELLED:'Đã hủy'} as Record<string,string>)[s]??s;
export const paymentMethodLabel=(s:string)=>({COD:'COD',MOMO:'MoMo (mô phỏng)',BANK_TRANSFER:'Chuyển khoản (mô phỏng)',CASH:'Tiền mặt',CARD:'Thẻ'} as Record<string,string>)[s]??s;
const date=(v:string)=>new Date(v).toLocaleString('vi-VN');
export function MemberQuoteInfo({member,loyalty}:{member?:QuoteMember|null;loyalty:number}){return member?<div className="member-checkout-result"><b>{member.name||'Hội viên MilktyWay'}</b><p>Hạng: {memberTierLabels[member.tier]??member.tier} · {member.points.toLocaleString('vi-VN')} điểm</p><p>Giảm theo báo giá: {money(loyalty)}</p></div>:null;}
type LookupScope={profile:CustomerProfile;client:CustomerClient;isolated:boolean;expiresAt:number};
const isExpiredLookup=(e:unknown)=>e instanceof ApiError&&e.status===401;
export function LiveLookup(){
 const a=useLiveAuth(),nav=useNavigate(),loc=useLocation();
 // An optional existing verified account/old guest session is reused only for its own phone.
 // Verifying any other number uses a separate bearer-only client, without altering the account.
 const [lookupClient]=useState(()=>createCustomerClient(apiUrl,fetch,Date.now,'lookup'));
 const [phone,setPhone]=useState(a.profile?.phone??''),[challenge,setChallenge]=useState(''),[expires,setExpires]=useState(0),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 const [selection,setSelection]=useState<LookupScope|null>(()=>a.status==='signed'&&a.isMemberSession&&a.profile?{profile:a.profile,client:a.client,isolated:false,expiresAt:0}:null);
 const selectionRef=useRef(selection);
 const selectScope=useCallback((scope:LookupScope|null)=>{selectionRef.current=scope;setSelection(scope);},[]);
 const lock=useRef(false),phoneInput=useRef<HTMLInputElement>(null);
 const sendWait=useOtpWait(lookupClient,'send',phone),verifyWait=useOtpWait(lookupClient,'verify');
 const remaining=useOtpRemaining(challenge?expires:0);
 const ready=a.status!=='loading';
 const verified=selection&&normalizePhone(phone)===selection.profile.phone?selection:null;
 const reset=()=>{setChallenge('');setCode('');setExpires(0);setError('');};
 useEffect(()=>()=>lookupClient.discardLookup(),[lookupClient]);
 const expireLookup=useCallback((scope:LookupScope)=>{
   if(selectionRef.current!==scope)return;
   lookupClient.discardLookup();selectScope(null);setChallenge('');setCode('');setExpires(0);
   setError('Phiên tra cứu đã hết hạn. Vui lòng bấm Tra cứu để xác thực lại số điện thoại.');
 },[lookupClient,selectScope]);
 const onLookupExpired=useMemo(()=>selection?.isolated?()=>expireLookup(selection):undefined,[selection,expireLookup]);
 useEffect(()=>{
   if(!selection?.isolated||!selection.expiresAt)return;
   const timer=window.setTimeout(()=>expireLookup(selection),Math.max(0,selection.expiresAt-Date.now()));
   return()=>window.clearTimeout(timer);
 },[selection,expireLookup]);
 function editPhone(value:string){
   if(value===phone)return;
   // Hide results immediately, before requesting OTP for the new number.
   // Do not carry an old order deep-link into the next identity's lookup.
   if(selectionRef.current){
     const params=new URLSearchParams(loc.search);
     if(params.has('order')){params.delete('order');nav({pathname:loc.pathname,search:params.toString()?('?'+params.toString()):''},{replace:true});}
   }
   lookupClient.discardLookup();selectScope(null);reset();setPhone(value);
 }
 async function request(){
   if(lock.current||!ready||verified||lookupClient.otpWait('send',normalizePhone(phone)).seconds)return;
   const normalized=normalizePhone(phone);
   if(!normalized){setError('Số điện thoại phải gồm 10 chữ số hợp lệ.');return;}
   lock.current=true;setBusy(true);setError('');
   try{
     const result=await lookupClient.requestOtp(normalized);
     if(!isUuid(result.challengeId)||!Number.isFinite(result.expiresIn)||result.expiresIn<=0)throw Error('Backend không trả yêu cầu OTP hợp lệ.');
     setPhone(normalized);setChallenge(result.challengeId);setExpires(Date.now()+result.expiresIn*1000);setCode('');
   }catch(e){setError(isRateLimited(e)?'':errorText(e));}finally{lock.current=false;setBusy(false);}
 }
 async function lookup(e:FormEvent){
   e.preventDefault();
   if(lock.current||!ready)return;
   if(verified){setRevision(v=>v+1);return;}
   const normalized=normalizePhone(phone);
   if(a.status==='signed'&&a.isMemberSession&&a.profile&&normalized===a.profile.phone){
     lookupClient.discardLookup();reset();selectScope({profile:a.profile,client:a.client,isolated:false,expiresAt:0});return;
   }
   await request();
 }
 async function verify(e:FormEvent){
   e.preventDefault();
   if(lock.current||!challenge||verified||!ready||lookupClient.otpWait('verify').seconds)return;
   if(!/^[0-9]{6}$/.test(code)){setError('Mã OTP phải gồm đúng 6 chữ số.');return;}
   if(Date.now()>=expires){setError('Mã OTP đã hết hạn. Vui lòng gửi lại mã.');return;}
   lock.current=true;setBusy(true);setError('');
   try{
     const profile=await lookupClient.verifyOtp(challenge,code,false);
     if(profile.phone!==normalizePhone(phone)){lookupClient.discardLookup();throw Error('Số điện thoại xác thực không khớp. Vui lòng tra cứu lại.');}
     const expiresAt=lookupClient.lookupExpiresAt();
     if(expiresAt<=Date.now())throw Error('Phiên tra cứu đã hết hạn.');
     selectScope({profile,client:lookupClient,isolated:true,expiresAt});reset();
   }catch(e){setError(isRateLimited(e)?'':errorText(e));}
   finally{lock.current=false;setBusy(false);}
 }
 function focusPhone(){if(lock.current)return;editPhone('');phoneInput.current?.focus();}
 return <section className="feature-page tra-cuu-page live-lookup-page">
   <div className="page-kicker">
     <span className="eyebrow">MILKTYWAY LOOKUP CENTER</span>
     <h1>Tra cứu thông tin</h1>
     <p>Tra cứu lịch sử mua hàng và theo dõi đơn hàng bằng số điện thoại đã đặt hàng. Không cần đăng ký tài khoản.</p>
   </div>
   <form className="feature-card tra-cuu-search-form" onSubmit={lookup}>
     <label>Số điện thoại
       <input ref={phoneInput} type="tel" inputMode="tel" autoComplete="tel" placeholder="Nhập số điện thoại đã đặt hàng" required value={phone} disabled={!ready||busy}
         onChange={e=>editPhone(e.target.value)}/>
     </label>
     <button type="submit" className="btn btn-primary" disabled={!ready||busy||(!verified&&sendWait.seconds>0&&(!a.isMemberSession||normalizePhone(phone)!==a.profile?.phone))}>{busy&&!challenge?'Đang xử lý…':!verified&&sendWait.seconds&&!challenge&&(!a.isMemberSession||normalizePhone(phone)!==a.profile?.phone)?'Thử lại '+otpClock(sendWait.seconds):'Tra cứu'}</button>
   </form>
   {!ready&&<div className="feature-card" role="status"><p>Đang kiểm tra phiên đăng nhập…</p></div>}
   {!verified&&!challenge&&sendWait.seconds>0&&sendWait.limited&&!sendWait.exact&&<p className="otp-wait-note">Nếu đã đủ 5 lượt trong một giờ, BE có thể yêu cầu chờ lâu hơn.</p>}
   {error&&(!challenge||verified)&&<p className="form-feedback" role="alert">{error}</p>}
   {ready&&!verified&&challenge&&<form className="feature-card otp-verification-card" onSubmit={verify}>
     <span className="eyebrow">PHONE VERIFICATION</span>
     <h2>Xác thực số điện thoại</h2>
     <p>Nhập mã OTP xác thực cho {phone} để xem đơn hàng. Không cần đăng nhập hội viên.</p>
     <label>Mã OTP gồm 6 chữ số
       <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" required value={code} disabled={busy}
         onChange={e=>{setCode(e.target.value.replace(/\D/g,''));setError('');}} placeholder="Nhập mã OTP"/>
     </label>
     {error&&<p className="payment-failed-description" role="alert">{error}</p>}
     <OtpChallengeTimers remaining={remaining} wait={sendWait}/>
     <OtpWaitNotice wait={verifyWait} action="verify"/>
     <div className="lookup-otp-actions">
       <button type="submit" className="btn btn-primary lookup-otp-submit" disabled={busy||remaining===0||verifyWait.seconds>0}>{busy?'Đang xác thực…':remaining===0?'Mã OTP hết hạn':verifyWait.seconds?'Thử lại '+otpClock(verifyWait.seconds):'Xác thực OTP'}</button>
       <div className="lookup-otp-secondary"><button type="button" className="otp-text-action lookup-otp-back" disabled={busy} onClick={focusPhone}>Đổi số điện thoại</button>
       <button type="button" className="otp-text-action lookup-otp-resend" disabled={busy||sendWait.seconds>0} onClick={()=>void request()}>{sendWait.seconds?`Gửi lại mã (${otpClock(sendWait.seconds)})`:'Gửi lại mã'}</button></div>
     </div>
   </form>}
   {verified&&<LiveOrders key={verified.profile.id+':'+revision} embedded lookupScope={verified} onLookupExpired={onLookupExpired}/>}
 </section>;
}
export function LiveOrders({embedded=false,lookupScope,onLookupExpired}:{embedded?:boolean;lookupScope?:LookupScope;onLookupExpired?:()=>void}={}){const a=useLiveAuth(),loc=useLocation();const client=lookupScope?.client??a.client,profile=lookupScope?.profile??a.profile;const [tab,setTab]=useState<OrderTab>('ACTIVE'),[page,setPage]=useState(1),[list,setList]=useState<OrderSummary[]>([]),[total,setTotal]=useState(0),[counts,setCounts]=useState<Partial<Record<OrderTab,number>>>({}),[loading,setLoading]=useState(true),[error,setError]=useState(''),[revision,setRevision]=useState(0),[selected,setSelected]=useState('');const owner=profile?.id;
 const requested=new URLSearchParams(loc.search).get('order');useEffect(()=>{if(isUuid(requested))setSelected(requested!);},[requested]);
 useEffect(()=>{if(!owner)return;let active=true;let request:AbortController|null=null;const load=(initial=false)=>{request?.abort();const c=new AbortController();request=c;if(initial){setLoading(true);setList([]);}setError('');client.orders(tab,page,c.signal).then(r=>{if(active&&!c.signal.aborted){if(!Array.isArray(r.data)||!r.meta)throw Error('Danh sách đơn không hợp lệ.');setList(r.data);setTotal(r.meta.total);setCounts(r.meta.counts??{});}}).catch(e=>{if(active&&!c.signal.aborted){if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else setError(errorText(e));}}).finally(()=>{if(active&&!c.signal.aborted)setLoading(false);});};load(true);const timer=setInterval(()=>load(),15000);return()=>{active=false;request?.abort();clearInterval(timer);};},[client,owner,tab,page,revision,onLookupExpired]);
 const refresh=()=>setRevision(v=>v+1);if(!profile||(embedded&&!lookupScope))return null;
 return <section className={embedded?"tra-cuu-results":"feature-page tra-cuu-page"}><section className="feature-card tra-cuu-orders-card"><div className="feature-heading-row"><div><h2>Đơn hàng của bạn</h2><p>Số điện thoại: {profile.phone}{embedded?" · Đã xác thực":""}</p></div><button type="button" className="btn btn-soft btn-small" onClick={refresh}><RefreshCw size={15}/> Tải lại</button></div><div className={embedded?"tra-cuu-tabs":"live-order-tabs"}>{(['ACTIVE','COMPLETED','CANCELLED'] as const).map((t,i)=><button type="button" key={t} className={embedded?(tab===t?'tra-cuu-tab active':'tra-cuu-tab'):(tab===t?'chip active':'chip')} aria-pressed={tab===t} onClick={()=>{setTab(t);setPage(1);}}>{embedded?<>{['Đơn đang xử lý','Đơn hoàn tất','Đơn đã hủy'][i]}{counts[t]!==undefined&&<span>{counts[t]}</span>}</>:<>{['Đang xử lý','Hoàn tất','Đã hủy'][i]}{counts[t]!==undefined?` (${counts[t]})`:''}</>}</button>)}</div>{error&&<p role="alert" className="account-error">{error} <button onClick={lookupScope?.isolated?refresh:()=>void a.restore()}>{lookupScope?.isolated?"Thử lại":"Kiểm tra phiên"}</button></p>}{loading?<p role="status">Đang tải đơn hàng…</p>:!list.length?<p className="feature-empty">Chưa có đơn hàng trong mục này.</p>:<div className="tra-cuu-order-list">{list.map(o=><article className={embedded?"history-order-card tra-cuu-order-card live-order-card":"history-order-card live-order-card"} key={o.id}><div className="feature-heading-row"><div><h3>{o.code}</h3><small>{date(o.createdAt)}</small></div><span className="status-pill">{orderStatusLabel(o.status)}</span></div><div className="feature-order-item"><span>{o.firstItemName||'Đơn hàng'} · {o.itemCount} món</span><b>{money(o.totalVnd)}</b></div><div className="feature-info-grid"><div><small>Chi nhánh</small><b>{o.branch.name}</b></div><div><small>Thanh toán</small><b>{paymentStatusLabel(o.paymentStatus)}</b></div></div>{o.hasPendingCancelRequest&&<p>Đang chờ xử lý yêu cầu hủy</p>}<div className="live-order-actions"><button type="button" className="btn btn-soft btn-small" onClick={()=>setSelected(o.id)}>Xem chi tiết</button></div></article>)}</div>}{total>10&&<div className="live-page-controls"><button className="btn btn-soft btn-small" disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Trước</button><span>Trang {page}/{Math.ceil(total/10)}</span><button className="btn btn-soft btn-small" disabled={page*10>=total} onClick={()=>setPage(p=>p+1)}>Sau</button></div>}</section>{selected&&<LiveOrderDetail clientOverride={client} readOnlyLookup={embedded} onLookupExpired={onLookupExpired} key={selected} id={selected} onClose={()=>{setSelected('');refresh();}} onChanged={refresh}/>}</section>;
}
export function LiveOrderDetail({id,onClose,onChanged,clientOverride,onLookupExpired,readOnlyLookup=false}:{id:string;onClose:()=>void;onChanged:()=>void;clientOverride?:CustomerClient;onLookupExpired?:()=>void;readOnlyLookup?:boolean}){
 const a=useLiveAuth();const client=clientOverride??a.client;const modal=useRef<HTMLDialogElement>(null),outsideDown=useRef(false);const [order,setOrder]=useState<CustomerOrder|null>(null),[error,setError]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[cancelOpen,setCancelOpen]=useState(false),[cancelError,setCancelError]=useState('');const lock=useRef(false);const [revision,setRevision]=useState(0);
 useEffect(()=>{const el=modal.current;if(el&&!el.open)el.showModal();return()=>{if(el?.open)el.close();};},[]);
 function outside(e:{clientX:number;clientY:number;currentTarget:HTMLDialogElement;target:EventTarget}){
   const r=e.currentTarget.getBoundingClientRect();
   return e.target===e.currentTarget&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom);
 }
 const cancelMessage=order?.status==='CANCELLED'?cancellationLabel(order.cancelReason??[...order.timeline].reverse().find(e=>e.toStatus==='CANCELLED')?.reason):'';
 useEffect(()=>{let active=true;let request:AbortController|null=null;const load=()=>{request?.abort();const c=new AbortController();request=c;client.order(id,c.signal).then(o=>{if(active&&!c.signal.aborted){if(o.id!==id||!Array.isArray(o.items))throw Error('Chi tiết đơn không hợp lệ.');setOrder(validateOrderAmounts(o));setError('');}}).catch(e=>{if(active&&!c.signal.aborted){if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else setError(errorText(e));}});};load();const timer=setInterval(load,10000);return()=>{active=false;request?.abort();clearInterval(timer);};},[client,id,revision,onLookupExpired]);
 const refresh=()=>{setRevision(v=>v+1);onChanged();};
 async function cancel(e:FormEvent){e.preventDefault();if(lock.current||!cancelOpen||!order?.canRequestCancel)return;if(reason.trim().length<10||reason.trim().length>500){setCancelError('Nhập lý do từ 10 đến 500 ký tự.');return;}lock.current=true;setBusy(true);setCancelError('');try{const o=await client.cancelOrder(id,reason.trim());setOrder(validateOrderAmounts(o));setReason('');setCancelOpen(false);onChanged();}catch(e){if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else setCancelError(errorText(e));}finally{lock.current=false;setBusy(false);}}
 return <dialog ref={modal} className="live-order-dialog" onCancel={e=>{e.preventDefault();onClose();}} aria-label="Chi tiết đơn hàng" onPointerDown={e=>{outsideDown.current=outside(e);}} onClick={e=>{if(outsideDown.current&&outside(e))onClose();outsideDown.current=false;}}><div className="live-order-dialog-scroll" tabIndex={0} aria-label="Nội dung chi tiết đơn hàng"><div className="feature-heading-row"><h2>{order?.code??'Chi tiết đơn hàng'}</h2><button className="account-icon-button" type="button" autoFocus aria-label="Đóng" onClick={onClose}><X size={20}/></button></div>{error&&<p role="alert" className="account-error">{error}</p>}{!order?<p>Đang tải thông tin…</p>:<><span className="status-pill">{orderStatusLabel(order.status)}</span>{cancelMessage&&<p className="live-cancel-note">{cancelMessage}</p>}{order.cancelNote&&<p className="live-cancel-note">{order.cancelNote}</p>}{order.cancelledAt&&<p className="account-muted">Hủy lúc {date(order.cancelledAt)}</p>}<OrderDeadline order={order}/><div className="feature-info-grid"><div><small>Chi nhánh</small><b>{order.branch.name}</b></div><div><small>Ngày đặt</small><b>{date(order.createdAt)}</b></div><div><small>Phương thức</small><b>{paymentMethodLabel(order.paymentMethod)}</b></div><div><small>Thanh toán</small><b>{paymentStatusLabel(order.paymentStatus)}</b></div>{order.recipient&&<><div><small>Người nhận</small><b>{order.recipient.name} · {order.recipient.phone}</b></div><div><small>Địa chỉ</small><b>{order.recipient.address}</b></div></>}</div><div className="summary-divider"/><h3>Sản phẩm</h3>{order.items.map(i=><div className="feature-order-item" key={i.id}><span><b>{i.quantity} × {i.productName}</b><small>{[i.sizeCode,...i.options.map(v=>v.name+(v.quantity>1?' ×'+v.quantity:''))].join(' · ')}</small></span><b>{money(orderLineAmount(i))}</b></div>)}<div className="confirmation-row"><span>Tạm tính</span><b>{money(order.subtotalVnd)}</b></div><div className="confirmation-row"><span>Giảm trừ</span><b>−{money(orderAmounts(order).otherDiscountVnd)}</b></div>{orderAmounts(order).manualDiscountVnd>0&&<div className="confirmation-row"><span>Giảm giá tại quầy</span><b>−{money(orderAmounts(order).manualDiscountVnd)}</b></div>}<div className="confirmation-row"><span>Giao hàng</span><b>{money(order.shippingFeeVnd)}</b></div><div className="summary-total"><span>Tổng thanh toán</span><b>{money(order.totalVnd)}</b></div><OrderPaymentHistory order={order} client={client} readOnly={readOnlyLookup||!a.isMemberSession} revision={revision}/><h3>Tiến trình</h3><div className="order-timeline">{order.timeline.map((e,i)=><div className="timeline-item" key={i}><span className="timeline-dot"/><div><b>{orderStatusLabel(e.toStatus)}</b><small>{date(e.at)} {cancellationLabel(e.reason)||e.note}</small></div></div>)}</div>{order.cancelRequest&&<div className="feature-card-inner"><b>Yêu cầu hủy: {({PENDING:'Đang chờ',APPROVED:'Đã duyệt',REJECTED:'Từ chối'})[order.cancelRequest.status]}</b><p>{order.cancelRequest.reason}</p>{order.cancelRequest.reviewNote&&<p>Phản hồi: {order.cancelRequest.reviewNote}</p>}</div>}{order.canRequestCancel&&cancelOpen&&<form className="live-cancel-form" onSubmit={cancel} noValidate><label>Lý do yêu cầu hủy<textarea rows={3} required minLength={10} maxLength={500} value={reason} disabled={busy} placeholder="Nhập lý do (ít nhất 10 ký tự)" onChange={e=>{setReason(e.target.value);setCancelError('');}}/></label><small className="account-muted">{reason.trim().length}/500 ký tự</small>{cancelError&&<p className="account-error" role="alert">{cancelError}</p>}<div className="live-order-footer-actions"><button type="button" className="btn btn-soft btn-small" disabled={busy} onClick={()=>{setCancelOpen(false);setReason('');setCancelError('');}}>Quay lại</button><button type="submit" className="btn btn-primary btn-small" disabled={busy}>{busy?'Đang gửi…':'Gửi yêu cầu hủy'}</button></div></form>}{!readOnlyLookup&&a.isMemberSession&&paymentTestEnabled&&order.status==='AWAITING_PAYMENT'&&['MOMO','BANK_TRANSFER'].includes(order.paymentMethod)&&<LivePayment clientOverride={client} onLookupExpired={onLookupExpired} orderId={id} method={order.paymentMethod as 'MOMO'|'BANK_TRANSFER'} onChanged={refresh}/>}<div className="live-order-footer-actions">{order.canRequestCancel&&!cancelOpen&&<button type="button" className="btn btn-soft btn-small live-cancel-trigger" onClick={()=>{setCancelOpen(true);setCancelError('');}}>Yêu cầu hủy đơn</button>}{!readOnlyLookup&&a.isMemberSession&&['COMPLETED','CANCELLED'].includes(order.status)&&<Link className="btn btn-soft btn-small" to={'/account/complaints?order='+encodeURIComponent(order.id)} onClick={onClose}>Gửi khiếu nại</Link>}<button type="button" className="btn btn-soft btn-small" onClick={refresh}>Cập nhật trạng thái</button></div></>}</div></dialog>;
}
function OrderDeadline({order}:{order:CustomerOrder}){
 const deadline=order.status==='PENDING_CONFIRMATION'?order.confirmDueAt:order.status==='AWAITING_PAYMENT'?order.paymentDueAt:null;
 const ms=deadline?Date.parse(deadline):0;
 const remaining=useOtpRemaining(Number.isFinite(ms)?ms:0);
 if(!deadline||!Number.isFinite(ms))return null;
 return <div className="feature-card-inner live-deadline"><span>{order.status==='PENDING_CONFIRMATION'?'Hạn cửa hàng xác nhận':'Hạn thanh toán'}: {date(deadline)}</span><b>{remaining?otpClock(remaining):'Đã đến hạn · chờ hệ thống cập nhật'}</b></div>;
}
function OrderPaymentHistory({order,client,readOnly,revision}:{order:CustomerOrder;client:CustomerClient;readOnly:boolean;revision:number}){
 const [rows,setRows]=useState<Payment[]|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false);
 useEffect(()=>{
  setRows(null);setError('');setLoading(false);if(readOnly)return;
  let active=true,request:AbortController|null=null;
  const load=(initial=false)=>{
   // Same order can receive more refunds while still PARTIALLY_REFUNDED.
   if(request)return;
   const c=new AbortController();request=c;
   if(initial)setLoading(true);
   client.payments(order.id,c.signal).then(v=>{
    if(active&&!c.signal.aborted){
     if(refundTotalFromPayments(v,order.id)===null)throw Error('Lịch sử thanh toán hoặc hoàn tiền không hợp lệ.');
     setRows(v);setError('');
    }
   }).catch(e=>{if(active&&!c.signal.aborted){setRows(null);setError(errorText(e));}})
   .finally(()=>{if(request===c)request=null;if(active&&!c.signal.aborted)setLoading(false);});
  };
  load(true);
  const refresh=()=>{if(document.visibilityState==='visible')load();};
  const timer=window.setInterval(refresh,15000);
  window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
  return()=>{active=false;request?.abort();window.clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
 },[client,order.id,readOnly,revision,order.paymentStatus]);
 const summary=order.payments??[];
 const refunded=!readOnly&&rows?refundTotalFromPayments(rows,order.id):null;
 const hasRefund=['PARTIALLY_REFUNDED','REFUNDED'].includes(order.paymentStatus);
 return <div className="live-payment-history"><h3>Lịch sử thanh toán</h3>{!readOnly&&loading&&<p role="status">Đang tải giao dịch…</p>}{!readOnly&&error&&<p className="account-muted" role="alert">Chưa tải được chi tiết giao dịch. {error}</p>}
  {refunded!==null&&refunded>0&&<div className="confirmation-row"><span>Tổng đã hoàn tiền</span><b>{money(refunded)}</b></div>}
  {hasRefund&&refunded===null&&readOnly&&<p className="account-muted">Phiên tra cứu chỉ hiển thị trạng thái, không có số tiền hoàn chi tiết.</p>}
  {hasRefund&&!readOnly&&rows&&(refunded===null||refunded===0)&&<p className="account-muted">Chưa có dữ liệu hoàn tiền chi tiết. Vui lòng cập nhật trạng thái.</p>}
  {(!readOnly&&rows?rows:summary).map((p,i)=><div className="feature-card-inner" key={'id' in p?String(p.id):i}><div className="feature-heading-row"><b>{paymentMethodLabel(p.method)} · {money(p.amountVnd)}</b><span>{paymentStatusLabel(p.status)}</span></div>{p.createdAt&&<small>{date(p.createdAt)}</small>}{'failureReason' in p&&p.failureReason&&<p>{cancellationLabel(p.failureReason)||p.failureReason}</p>}{'refunds' in p&&p.refunds?.map(r=><div className="confirmation-row" key={r.id}><span>Hoàn tiền · {r.reason} · {date(r.createdAt)}</span><b>{money(r.amountVnd)}</b></div>)}</div>)}
 {!summary.length&&!rows?.length&&!loading&&<p className="account-muted">Chưa có giao dịch được ghi nhận.</p>}</div>;
}
function safeCheckoutUrl(value:string|null){try{if(!value)return '';const u=new URL(value),base=new URL(apiBase(apiUrl));return u.origin===base.origin&&u.pathname.startsWith('/payments/mock/')?u.href:'';}catch{return '';}}
export function LivePayment({orderId,method,onChanged,clientOverride,onLookupExpired}:{orderId:string;method:'MOMO'|'BANK_TRANSFER';onChanged:()=>void;clientOverride?:CustomerClient;onLookupExpired?:()=>void}){
 const a=useLiveAuth();const client=clientOverride??a.client;const [payment,setPayment]=useState<Payment|null>(null),[ready,setReady]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false);const key=useRef(''),lock=useRef(false);const callback=useRef(onChanged);callback.current=onChanged;
 async function load(){const rows=await client.payments(orderId);if(!Array.isArray(rows))throw Error('Danh sách giao dịch không hợp lệ.');const latest=[...rows].sort((x,y)=>Number(y.status==='PENDING')-Number(x.status==='PENDING'))[0]??null;setPayment(latest?await client.payment(latest.id):null);setReady(true);}
 useEffect(()=>{let active=true;load().catch(e=>{if(active){if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else setError(errorText(e));}});return()=>{active=false;};},[client,orderId,onLookupExpired]);
 useEffect(()=>{if(!payment||payment.status!=='PENDING')return;let active=true;const t=setInterval(()=>client.payment(payment.id).then(p=>{if(!active)return;setPayment(p);if(p.status!=='PENDING'){key.current='';callback.current();}}).catch(e=>{if(active){if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else setError(errorText(e));}}),3500);return()=>{active=false;clearInterval(t);};},[client,payment?.id,payment?.status,onLookupExpired]);
 async function action(cancel=false){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(cancel&&payment){setPayment(await client.cancelPayment(payment.id));key.current='';callback.current();}else{if(!key.current)key.current=crypto.randomUUID();const p=await client.createPayment(orderId,method,key.current);if(p.orderId!==orderId)throw Error('Giao dịch không đúng đơn.');setPayment(p);}}catch(e){if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else{setError(errorText(e));try{await load();}catch{}}}finally{lock.current=false;setBusy(false);}}
 const checkout=payment&&payment.simulated===true?safeCheckoutUrl(payment.checkoutUrl):'';
 return <div className="feature-card-inner live-payment"><h3>Thanh toán kiểm thử qua Backend</h3><p>Giao dịch mô phỏng, không chuyển tiền thật.</p>{error&&<p role="alert" className="account-error">{error}</p>}{payment&&<p>{paymentStatusLabel(payment.status)} · {money(payment.amountVnd)}{payment.expiresAt?' · Hết hạn '+date(payment.expiresAt):''}</p>}{payment?.status==='PENDING'?<>{checkout?<>{payment.qrDataUrl?.startsWith('data:image/png;base64,')&&<img className="live-payment-qr" src={payment.qrDataUrl} alt="QR trang thanh toán kiểm thử"/>}<a className="btn btn-primary" href={checkout} target="_blank" rel="noopener noreferrer">Mở cổng kiểm thử</a></>:<p>URL thanh toán không hợp lệ hoặc không cùng Backend. Kiểm tra PAYMENT_PUBLIC_URL.</p>}<button className="btn btn-soft" disabled={busy} onClick={()=>void action(true)}>Hủy giao dịch</button></>:payment?.status==='SUCCEEDED'?<p role="status">Backend đã ghi nhận thanh toán thử thành công.</p>:<button className="btn btn-primary" disabled={busy||!ready} onClick={()=>void action()}>Tạo giao dịch thử</button>}<button className="btn btn-soft btn-small" onClick={()=>load().catch(e=>{if(onLookupExpired&&isExpiredLookup(e))onLookupExpired();else setError(errorText(e));})}>Tải lại giao dịch</button></div>;
}
