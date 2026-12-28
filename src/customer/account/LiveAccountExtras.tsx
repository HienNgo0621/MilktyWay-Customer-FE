import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {Link,useSearchParams} from 'react-router-dom';
import {Heart} from 'lucide-react';
import {useAccount} from './AccountContext';
import {FavoriteButton} from './AccountPages';
import type {ComplaintDraft} from './LiveAccount';
import type {CustomerClient,OrderSummary} from '../services/customerApi';
import {complaintCategories,tierLabel,type Complaint,type ComplaintCategory,type Favorite,type Loyalty,type LoyaltyTransaction} from '../services/accountApiTypes';
import {ApiError,isUuid,messageOf} from '../services/liveApi';
import {money,type Product} from '../data';

const date=(v:string|null|undefined)=>v?new Date(v).toLocaleString('vi-VN'):'—';
function Notice({error,retry}:{error:string;retry:()=>void}){return <p className="account-error" role="alert">{error} <button type="button" className="account-secondary" onClick={retry}>Tải lại</button></p>;}
function useServerValue<T>(load:(signal:AbortSignal)=>Promise<T>,refreshVersion=0){
 const [value,setValue]=useState<T|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{const c=new AbortController();setLoading(true);setError('');setValue(null);load(c.signal).then(v=>{if(!c.signal.aborted)setValue(v);}).catch(e=>{if(!c.signal.aborted)setError(messageOf(e));}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();},[load,revision,refreshVersion]);
 return {value,error,loading,reload:()=>setRevision(v=>v+1)};
}
type PageResult<T>={data:T[];meta?:{total:number}};
function usePaged<T>(load:(page:number,signal:AbortSignal)=>Promise<PageResult<T>>,page:number,refreshVersion=0){
 const fetchPage=useCallback((signal:AbortSignal)=>load(page,signal).then(r=>{if(!Array.isArray(r.data)||!r.meta||!Number.isSafeInteger(r.meta.total)||r.meta.total<0)throw Error('Danh sách Backend không hợp lệ.');return {rows:r.data,total:r.meta.total};}),[load,page]);
 return useServerValue(fetchPage,refreshVersion);
}
function Pagination({page,total,onChange}:{page:number;total:number;onChange:(v:number)=>void}){return total>10?<div className="live-page-controls"><button className="account-secondary" type="button" disabled={page<=1} onClick={()=>onChange(page-1)}>Trước</button><span>Trang {page}/{Math.ceil(total/10)}</span><button className="account-secondary" type="button" disabled={page*10>=total} onClick={()=>onChange(page+1)}>Sau</button></div>:null;}

export function LiveFavoriteList({client,branchId,products,onPick}:{client:CustomerClient;branchId?:string;products:Product[];onPick:(p:Product)=>void}){
 const a=useAccount(),live=a.livePreferences!;
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 const signature=live.favorites.map(x=>x.productId).join(',');
 const load=useCallback(async(signal:AbortSignal)=>branchId?client.favorites(branchId,signal):null,[client,branchId,signature]);
 const branch=useServerValue(load);
 const branchRows=branch.value;
 const find=(f:Favorite)=>branchRows?.find(x=>x.productId===f.productId);
 async function remove(id:string){if(busy)return;setBusy(true);setError('');try{await live.toggleFavorite(id);}catch(e){setError(messageOf(e));}finally{setBusy(false);}}
 return <section className="account-panel account-form"><div className="account-section-head"><h2>Món yêu thích</h2><button className="account-secondary" type="button" onClick={()=>{void live.refreshFavorites();branch.reload();}}>Tải lại</button></div>
 {live.favoriteStatus==='loading'&&<p role="status">Đang tải món yêu thích…</p>}
 {live.favoriteStatus==='error'&&<Notice error={live.favoriteError} retry={live.refreshFavorites}/>}
 {branch.error&&<Notice error={branch.error} retry={branch.reload}/>}
 {error&&<p className="account-error" role="alert">{error}</p>}
 {live.favoriteStatus==='ready'&&!live.favorites.length&&<p>Chưa lưu món nào. <Link to="/menu">Khám phá Menu</Link></p>}
 <div className="account-favorites">{live.favorites.map(f=>{
   const p=products.find(x=>String(x.id)===f.productId),row=find(f)??f;
   const available=!!branchId&&!!p&&!!p.live?.isAvailable&&!branch.loading&&!branch.error&&branchRows?.some(x=>x.productId===f.productId&&x.availability==='AVAILABLE');
   const img=p?.image||(row.imageUrl&&/^https?:\/\//i.test(row.imageUrl)?row.imageUrl:'/milktyway-placeholder.svg');
   return <article key={f.productId}><img src={img} alt={row.name} loading="lazy"/><div><b>{row.name}</b><p>{available&&p?money(p.price):row.availability==='DISCONTINUED'?'Đã ngừng bán':!branchId?'Chọn chi nhánh để xem giá':branch.loading?'Đang kiểm tra chi nhánh…':branch.error?'Chưa kiểm tra được món':'Không khả dụng tại chi nhánh'}</p><div className="account-actions"><button className="account-primary" disabled={!available} onClick={()=>p&&onPick(p)}>Chọn món</button>{p?<FavoriteButton product={p}/>:<button type="button" className="account-favorite-button" title="Bỏ yêu thích" aria-label={'Bỏ yêu thích '+row.name} aria-pressed disabled={busy||live.favoriteBusy||live.favoriteStatus!=='ready'} onClick={()=>void remove(f.productId)}><Heart size={19} fill="currentColor"/></button>}</div></div></article>;
 })}</div></section>;
}

function LoyaltySummary({value}:{value:Loyalty}){return <><div className="live-loyalty-top"><b>{tierLabel(value.tier)}</b><strong>{value.points.toLocaleString('vi-VN')} điểm</strong></div><progress className="live-loyalty-progress" value={value.progressPercent} max={100} aria-label="Tiến độ hạng hội viên"/><p className="account-muted">{value.nextTier?'Cần thêm '+value.nextTier.pointsNeeded.toLocaleString('vi-VN')+' điểm để lên hạng '+tierLabel(value.nextTier.tier):'Đã đạt hạng cao nhất.'}</p><p>{value.benefit.discountPercent>0?'Giảm '+value.benefit.discountPercent+'%': 'Quyền lợi theo hạng'}{value.benefit.flatDiscountVnd>0?' · Giảm '+money(value.benefit.flatDiscountVnd):''}</p></>;}
// When refund/return is completed in Management, reload from BE (never recompute points locally).
function useFocusRefresh(enabled=true){
 const [version,setVersion]=useState(0);
 const refresh=useCallback(()=>setVersion(v=>v+1),[]);
 useEffect(()=>{
  if(!enabled)return;
  const focus=()=>{if(document.visibilityState==='visible')refresh();};
  window.addEventListener('focus',focus);document.addEventListener('visibilitychange',focus);
  return()=>{window.removeEventListener('focus',focus);document.removeEventListener('visibilitychange',focus);};
 },[enabled,refresh]);
 return [version,refresh] as const;
}
export function LoyaltyCard({client,refreshVersion}:{client:CustomerClient;refreshVersion?:number}){
 const [focusVersion]=useFocusRefresh(refreshVersion===undefined);
 const load=useCallback((signal:AbortSignal)=>client.loyalty(signal),[client]),state=useServerValue(load,refreshVersion??focusVersion);
 return <section className="account-panel account-form"><h2>Thành viên MilktyWay</h2>{state.loading&&<p role="status">Đang tải điểm hội viên…</p>}{state.error&&<Notice error={state.error} retry={state.reload}/>}
 {state.value&&<LoyaltySummary value={state.value}/>}<Link to="/account/loyalty">Xem lịch sử điểm</Link><Link to="/account/orders">Xem đơn hàng</Link></section>;
}
export function LiveLoyalty({client}:{client:CustomerClient}){
 const [page,setPage]=useState(1);
 const load=useCallback((page:number,signal:AbortSignal)=>client.loyaltyTransactions(page,signal),[client]);
 const [refreshVersion,refresh]=useFocusRefresh();
 const state=usePaged<LoyaltyTransaction>(load,page,refreshVersion);
 return <div className="account-addresses-v3"><LoyaltyCard client={client} refreshVersion={refreshVersion}/><section className="account-panel account-form"><div className="account-section-head"><h2>Lịch sử điểm</h2><button className="account-secondary" onClick={refresh}>Tải lại</button></div>
 {state.loading&&<p role="status">Đang tải lịch sử…</p>}{state.error&&<Notice error={state.error} retry={state.reload}/>}
 {state.value&&<>{!state.value.rows.length&&<p>Chưa có giao dịch điểm.</p>}{state.value.rows.map(t=><article className="account-address" key={t.id}><div className="address-copy"><b>{({EARN:'Tích điểm',REVOKE:'Thu hồi điểm',REDEEM:'Sử dụng điểm',ADJUST:'Điều chỉnh điểm'})[t.type]??t.type}</b><p>{date(t.createdAt)}{t.order?' · '+t.order.code:''}</p>{t.expiresAt&&<p className="account-muted">Hạn sử dụng: {date(t.expiresAt)}</p>}{t.note&&<p>{t.note}</p>}</div><div className="live-points-amount"><b>{t.points>0?'+':''}{t.points} điểm</b><small>Số dư giao dịch: {t.balanceAfter}</small></div></article>)}<Pagination page={page} total={state.value.total} onChange={setPage}/></>}
 </section></div>;
}

const complaintStatus={OPEN:'Đang chờ xử lý',RESOLVED:'Đã giải quyết',REJECTED:'Từ chối'} as const;
export function LiveComplaints({client,owner,draft}:{client:CustomerClient;owner:string;draft:{current:ComplaintDraft|null}}){
 const [params]=useSearchParams(),requested=params.get('order');
 const previous=draft.current?.owner===owner?draft.current:null;
 const [filter,setFilter]=useState<'COMPLETED'|'CANCELLED'>(previous?.selected?.status==='CANCELLED'?'CANCELLED':'COMPLETED'),[ordersPage,setOrdersPage]=useState(1),[page,setPage]=useState(1);
 const [selected,setSelected]=useState<OrderSummary|null>(previous?.selected??null),[category,setCategory]=useState<ComplaintCategory>(previous?.category??'PRODUCT_QUALITY'),[content,setContent]=useState(previous?.content??''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const lock=useRef(false),contentInput=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{if(owner)draft.current={owner,selected,category,content};},[owner,selected,category,content,draft]);
 const loadOrders=useCallback((page:number,signal:AbortSignal)=>client.orders(filter,page,signal),[client,filter]);
 const orders=usePaged<OrderSummary>(loadOrders,ordersPage);
 const load=useCallback((page:number,signal:AbortSignal)=>client.complaints(page,signal),[client]);
 const history=usePaged<Complaint>(load,page);
 useEffect(()=>{if(!isUuid(requested))return;const c=new AbortController();client.order(requested,c.signal).then(o=>{if(!c.signal.aborted&&['COMPLETED','CANCELLED'].includes(o.status)){setFilter(o.status==='CANCELLED'?'CANCELLED':'COMPLETED');setSelected({id:o.id,code:o.code,branch:o.branch,status:o.status,paymentMethod:o.paymentMethod,paymentStatus:o.paymentStatus,totalVnd:o.totalVnd,itemCount:o.items.length,firstItemName:null,createdAt:o.createdAt,hasPendingCancelRequest:false});}}).catch(e=>{if(!c.signal.aborted)setError(messageOf(e));});return()=>c.abort();},[client,requested]);
 async function submit(e:FormEvent){e.preventDefault();if(lock.current)return;setError('');setNotice('');if(!selected){setError('Vui lòng chọn một đơn đã hoàn tất hoặc đã hủy trước khi gửi.');return;}const text=content.trim();if(text.length<10||text.length>2000){setError('Nội dung từ 10 đến 2000 ký tự.');contentInput.current?.focus();return;}lock.current=true;setBusy(true);setError('');setNotice('');try{await client.createComplaint({orderId:selected.id,category,content:text});setNotice('Đã gửi khiếu nại đến chi nhánh.');setContent('');setSelected(null);setPage(1);history.reload();}catch(e){setError(e instanceof ApiError&&e.status===401?'Phiên xác thực có vấn đề. Nội dung vẫn được giữ; kiểm tra phiên hoặc đăng nhập lại rồi xem lịch sử khiếu nại trước khi gửi lại.':messageOf(e));}finally{lock.current=false;setBusy(false);}}
 return <div className="account-addresses-v3"><form className="account-panel account-form live-complaint-form" onSubmit={submit} noValidate><h2>Gửi khiếu nại</h2><p className="account-muted">Chọn đơn đã hoàn tất hoặc đã hủy để gửi khiếu nại.</p>
 <div className="account-actions">{(['COMPLETED','CANCELLED'] as const).map(t=><button type="button" key={t} className={t===filter?'account-primary':'account-secondary'} disabled={busy} onClick={()=>{setFilter(t);setOrdersPage(1);setSelected(null);setError('');}}>{t==='COMPLETED'?'Đơn hoàn tất':'Đơn đã hủy'}</button>)}</div>
 {orders.loading&&<p role="status">Đang tải đơn hàng…</p>}{orders.error&&<Notice error={orders.error} retry={orders.reload}/>}
 {orders.value&&<><div className="live-complaint-orders">{orders.value.rows.map(o=><button key={o.id} type="button" aria-pressed={selected?.id===o.id} className={selected?.id===o.id?'account-primary':'account-secondary'} disabled={busy} onClick={()=>{setSelected(o);setError('');}}>{o.code} · {money(o.totalVnd)}</button>)}{!orders.value.rows.length&&<p>Không có đơn trong mục này.</p>}</div><Pagination page={ordersPage} total={orders.value.total} onChange={setOrdersPage}/></>}
 {selected&&<p>Đơn đã chọn: <b>{selected.code}</b> · {selected.branch.name}</p>}
 <label>Loại khiếu nại<select value={category} disabled={busy} onChange={e=>setCategory(e.target.value as ComplaintCategory)}>{Object.entries(complaintCategories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
 <label>Nội dung<textarea ref={contentInput} placeholder="Mô tả vấn đề bạn gặp phải" value={content} disabled={busy} onChange={e=>setContent(e.target.value)} required minLength={10} maxLength={2000} rows={4}/><small className="account-muted">Ít nhất 10 ký tự · {content.trim().length}/2000</small></label>
 {error&&<p className="account-error" role="alert">{error}</p>}{notice&&<p className="account-success" role="status">{notice}</p>}
 <button type="submit" className="account-primary" disabled={busy}>{busy?'Đang gửi…':'Gửi khiếu nại'}</button></form>
 <section className="account-panel account-form"><div className="account-section-head"><h2>Khiếu nại của tôi</h2><button type="button" className="account-secondary" onClick={history.reload}>Tải lại</button></div>
 {history.loading&&<p role="status">Đang tải khiếu nại…</p>}{history.error&&<Notice error={history.error} retry={history.reload}/>}
 {history.value&&<>{!history.value.rows.length&&<p>Chưa có khiếu nại.</p>}{history.value.rows.map(c=><article className="live-complaint-item" key={c.id}><div className="account-section-head"><b>{c.order.code} · {complaintCategories[c.category]}</b><span className="status-pill">{complaintStatus[c.status]}</span></div><small>{c.branch.name} · {date(c.createdAt)}</small><p>{c.content}</p>{c.response&&<div className="feature-card-inner"><b>Phản hồi chi nhánh</b><p>{c.response}</p><small>{date(c.respondedAt)}</small></div>}</article>)}<Pagination page={page} total={history.value.total} onChange={setPage}/></>}
 </section></div>;
}
