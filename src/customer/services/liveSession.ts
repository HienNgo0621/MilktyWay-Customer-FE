// Only live cart/branch and an opaque request fingerprint are stored; no guest PII is persisted.
import {isUuid,type OrderInput,type Line} from "./liveApi";
import type {CartItem} from "../data";
export type Pending = {key:string;digest:string;lines:Line[];branchId:string;total:number;actorId?:string;paymentMethod?:OrderInput["paymentMethod"]};
const storageKey=(base:string|undefined,part:string)=>`MilktyWay-live-v1:${base??""}:${part}`;
export function readCart(base:string|undefined):{branchId:string;items:CartItem[]}{
  try{const d=JSON.parse(sessionStorage.getItem(storageKey(base,"cart"))??"null");
    if(!d||!isUuid(d.branchId)||!Array.isArray(d.items))return {branchId:"",items:[]};
    return {branchId:d.branchId,items:d.items.filter((i:CartItem)=>isUuid(i.variantId)&&isUuid(i.productId)&&Array.isArray(i.options)&&typeof i.id==="string"&&Number.isInteger(i.quantity)&&i.quantity>=1&&i.quantity<=20)};
  }catch{return {branchId:"",items:[]};}
}
export function writeCart(base:string|undefined,branchId:string,items:CartItem[]){
  sessionStorage.setItem(storageKey(base,"cart"),JSON.stringify({branchId,items}));
}
export function readPending(base:string|undefined):Pending|null {
  const raw=sessionStorage.getItem(storageKey(base,"pending"));
  if(!raw)return null;
  const value=JSON.parse(raw) as Pending;
  if(!isUuid(value.key)||typeof value.digest!=="string"||!Array.isArray(value.lines)||!isUuid(value.branchId)||!Number.isSafeInteger(value.total))throw Error("Không thể khôi phục yêu cầu đặt hàng cũ. Hãy liên hệ cửa hàng trước khi đặt lại.");
  return value;
}
async function digest(input:OrderInput,actorId=""){
  if(!globalThis.crypto?.subtle||!globalThis.crypto.randomUUID)throw Error("Để đặt hàng an toàn, website phải dùng HTTPS hoặc localhost.");
  const data=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(actorId?{actorId,input}:input)));
  return Array.from(new Uint8Array(data),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function preparePending(base:string|undefined,input:OrderInput,actorId=""):Promise<Pending>{
  const old=readPending(base);
  const hash=await digest(input,actorId);
  if(old){if(old.digest!==hash||(old.actorId??"")!==actorId)throw Error("Đơn trước chưa xác định kết quả. Nhập lại đúng thông tin người nhận/ghi chú ban đầu để thử lại; không tạo đơn mới.");return old;}
  const next={key:crypto.randomUUID(),digest:hash,lines:input.lines,branchId:input.branchId,total:input.expectedTotalVnd,...(actorId?{actorId}:{}),paymentMethod:input.paymentMethod};
  sessionStorage.setItem(storageKey(base,"pending"),JSON.stringify(next));return next;
}
export function clearPending(base:string|undefined){sessionStorage.removeItem(storageKey(base,"pending"));}
