// D15: Hợp đồng API đề xuất, CHƯA kết nối backend; không giả lập thành công khi lỗi mạng.
// Chỉ dùng adapter này khi server đã triển khai và kiểm tra đúng hợp đồng.
import type { MemberProfile, Order } from '../data';
import {validateRegistration,type RegistrationInput} from '../account/registration';
export type QuoteInput = {branchId:string; items:{sku:string;size:string;sugar:string;ice:string;toppingIds:string[];quantity:number}[]};
export type Quote = {quoteId:string;subtotal:number;discount:number;shipping:number;tax:number;total:number;expiresAt:string};
export type OrderInput = {quoteId:string;recipient:{name:string;phone:string;address:string;note:string};paymentMethod:'COD'|'MOMO'|'BANK_TRANSFER'};
export interface CustomerApi {
  requestOtp(phone:string):Promise<{challengeId:string}>;
  verifyOtp(challengeId:string,code:string):Promise<{needsRegistration:boolean}>;
  register(name:string,email:string):Promise<MemberProfile>; // legacy contract
  registerMember(input:RegistrationInput):Promise<MemberProfile>; // UI v3: proposed verified registration contract
  me():Promise<MemberProfile>;
  logout():Promise<void>;
  orders():Promise<Order[]>;
  quote(input:QuoteInput):Promise<Quote>;
  createOrder(input:OrderInput,idempotencyKey:string):Promise<Order>;
}
export function createCustomerApi(base:string):CustomerApi {
  async function request<T>(path:string,method='GET',body?:unknown,key?:string):Promise<T>{
    const response=await fetch(base.replace(/\/$/,'')+path,{method,credentials:'include',cache:'no-store',headers:{Accept:'application/json',...(body!==undefined?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
    if(!response.ok) throw Error(`API ${response.status}: ${path}`);
    return response.status===204?undefined as T:await response.json() as T;
  }
  return {requestOtp:phone=>request('/auth/otp/request','POST',{phone}),verifyOtp:(challengeId,code)=>request('/auth/otp/verify','POST',{challengeId,code}),register:(name,email)=>request('/auth/register','POST',{name,email}),registerMember:input=>request('/auth/register','POST',validateRegistration(input)),me:()=>request('/customers/me'),logout:()=>request('/auth/logout','POST'),orders:()=>request('/customers/me/orders'),quote:input=>request('/cart/quote','POST',input),createOrder:(input,key)=>request('/orders','POST',input,key)};
}
// Trạng thái Management chưa đủ mô tả yêu cầu hủy/hoàn tiền; không suy diễn rejected = khách hủy.
export function mapPosStatus(order:{onlineDecision?:'accepted'|'rejected';preparation:'waiting'|'preparing'|'ready'|null;delivery:'pickup'|'waiting'|'delivering'|'delivered'|null}): Order['status']|null {
  if(order.onlineDecision==='rejected') return null; // cần lý do và trạng thái hủy từ backend
  if(order.delivery==='delivered') return 'COMPLETED';
  if(order.delivery==='delivering') return 'DELIVERING';
  if(order.preparation==='ready') return 'READY';
  if(order.preparation==='preparing') return 'PREPARING';
  return order.onlineDecision==='accepted'?'CONFIRMED':'PENDING_CONFIRMATION';
}
