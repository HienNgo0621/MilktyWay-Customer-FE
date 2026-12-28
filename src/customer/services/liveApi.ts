// MilktyWay Backend /api/v1 — guest and authenticated quotes/orders.
// This module never reads demo stores and never returns a fabricated success.
export type Id = string;
export type ApiDeliveryZone = {id:Id;branchId:Id;name:string;areaCode:string;feeVnd:number;isActive:boolean};
// Main BE returns these public fields; optional for older BE/dev fixtures.
export type ApiBranch = {id:Id;code:string;name:string;address:string;isActive:boolean;acceptsOnline:boolean;phone?:string|null;operatingHours?:string;deliveryZones?:ApiDeliveryZone[]};
export type Variant = {id:Id;sku:string;sizeCode:string;displayName:string;priceVnd:number|null;isAvailable:boolean};
export type MenuValue = {optionValueId:Id;code:string;isDefault:boolean;priceVnd:number|null;isAvailable:boolean};
export type ProductGroup = {optionGroupId:Id;code:string;isRequired:boolean;minSelect:number;maxSelect:number|null;maxQuantityPerValue:number;values:MenuValue[]};
export type MenuProduct = {id:Id;code:string;name:string;description:string|null;type:string;categoryId:Id;imageUrl:string|null;isFeatured:boolean;featuredRank:number|null;isAvailable:boolean;unavailableReason:string|null;priceFromVnd:number|null;variants:Variant[];optionGroups:ProductGroup[];comboItems?:{productName:string;quantity:number;sku:string}[]};
export type Menu = {generatedAt?:string;branch:{id:Id;code:string;name:string;isActive:boolean;acceptsOnline:boolean};categories:{id:Id;code:string;name:string;sortOrder:number}[];optionGroups:{id:Id;code:string;name:string;kind:string;selectionMode:string;values:{id:Id;code:string;name:string}[]}[];products:MenuProduct[]};
export type Selection = {optionValueId:Id;quantity:number};
export type Line = {variantId:Id;quantity:number;options:Selection[];note?:string;clientUnitPriceVnd?:number};
export type QuoteInput = {branchId:Id;channel:"ONLINE";lines:Line[]};
export type QuoteLine = {status:"OK"|"INVALID";quantity:number;lineTotalVnd:number|null;priceChanged?:boolean;errors?:{code:string;message:string}[];snapshot?:{unitPriceVnd:number;variantId:Id;options:{optionValueId:Id;name:string;quantity:number}[]}|null};
export type QuoteMember={customerId:string;name:string|null;tier:"BRONZE"|"SILVER"|"GOLD"|"VIP";points:number};
export type Quote = {member?:QuoteMember|null;branchId:Id;channel:"ONLINE";isValid:boolean;lines:QuoteLine[];subtotalVnd:number;memberDiscountVnd:number;promotionDiscountVnd:number;manualDiscountVnd?:number;shippingFeeVnd:number;totalVnd:number};
export type OrderInput = {branchId:Id;lines:Line[];recipient:{name:string;phone:string;address:string};note:string;paymentMethod:"COD"|"MOMO"|"BANK_TRANSFER";expectedTotalVnd:number};
type BackendStatus = "AWAITING_PAYMENT"|"PENDING_CONFIRMATION"|"CONFIRMED"|"PREPARING"|"READY"|"DELIVERING"|"COMPLETED"|"CANCELLED";
export type ServerOrder = {id:Id;code:string;branch:{id:Id;code:string;name:string};channel:"ONLINE";status:BackendStatus;paymentMethod:"COD"|"MOMO"|"BANK_TRANSFER";paymentStatus:"UNPAID"|"PAID"|"VOIDED"|"PARTIALLY_REFUNDED"|"REFUNDED";recipient:{name:string;phone:string;address:string}|null;note:string;items:{id:Id;productId:Id;variantId:Id;sku:string;productName:string;sizeCode:string;quantity:number;unitPriceVnd:number;lineTotalVnd?:number;discountVnd?:number;options:{optionGroupCode:string;optionValueId:Id;name:string;quantity:number}[]}[];subtotalVnd:number;memberDiscountVnd:number;promotionDiscountVnd:number;manualDiscountVnd?:number;shippingFeeVnd:number;totalVnd:number;createdAt:string;timeline:{toStatus:BackendStatus;at:string;note:string}[];canRequestCancel?:boolean;paymentAccessToken?:string;cancelRequest?:{id:Id;status:"PENDING"|"APPROVED"|"REJECTED";reason:string;createdAt:string}|null};
type Envelope<T> = {data:T;meta?:{page:number;pageSize:number;total:number}};
export class ApiError extends Error {
  constructor(public status:number,public code:string,message:string,public details?:unknown,public requestId?:string) {super(message);this.name="ApiError";}
}
export const isUuid=(x:unknown):x is string=>typeof x==="string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export const isMoney=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=0;
export const messageOf=(e:unknown)=>e instanceof Error?e.message:"Không thể kết nối hệ thống.";
export function apiBase(raw:string|undefined) {
  const base=(raw??"").trim().replace(/\/+$/,"");
  if(!base)throw new Error("Chưa cấu hình VITE_API_BASE_URL (ví dụ http://localhost:4000/api/v1).");
  const url=new URL(base);
  if(!["http:","https:"].includes(url.protocol)||url.username||url.password||url.search||url.hash||!url.pathname.endsWith("/api/v1"))throw Error("VITE_API_BASE_URL phải là URL HTTP(S) kết thúc bằng /api/v1.");
  if(typeof location!=="undefined"&&location.protocol==="https:"&&url.protocol!=="https:")throw Error("Website HTTPS cần Backend HTTPS.");
  return base;
}
export function createLiveApi(baseInput:string|undefined,fetcher:typeof fetch=fetch) {
  async function request<T>(path:string,method:"GET"|"POST"="GET",body?:unknown,signal?:AbortSignal,key?:string,token?:string):Promise<Envelope<T>>{
    const base=apiBase(baseInput);
    const controller=new AbortController();
    if(signal?.aborted)controller.abort();
    const cancel=()=>controller.abort();
    signal?.addEventListener("abort",cancel,{once:true});
    const timeout=setTimeout(cancel,15000);
    try{
      const res=await fetcher(base+path,{method,signal:controller.signal,credentials:"omit",cache:"no-store",headers:{Accept:"application/json","X-Requested-With":"MilktyWay",...(body!==undefined?{"Content-Type":"application/json"}:{}),...(key?{"Idempotency-Key":key}:{}),...(token?{Authorization:"Bearer "+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
      const json=await res.json().catch(()=>null);
      if(!res.ok)throw new ApiError(res.status,json?.error?.code??"HTTP_ERROR",json?.error?.message??`Backend trả lỗi HTTP ${res.status}.`,json?.error?.details,json?.error?.requestId);
      if(!json||!Object.prototype.hasOwnProperty.call(json,"data"))throw new Error("Phản hồi Backend không đúng định dạng data.");
      return json as Envelope<T>;
    } catch(e){if(e instanceof ApiError)throw e;if(controller.signal.aborted)throw Error("Kết nối API đã hết thời gian hoặc bị hủy. Vui lòng thử lại.");throw e;}finally{clearTimeout(timeout);signal?.removeEventListener("abort",cancel);}
  }
  return {
    async branches(signal?:AbortSignal){
      const all:ApiBranch[]=[];
      for(let page=1;page<=100;page++){
        const data=await request<ApiBranch[]>(`/branches?page=${page}&pageSize=100`,"GET",undefined,signal);
        if(!Array.isArray(data.data)||!data.meta||!Number.isSafeInteger(data.meta.total))throw Error("Danh sách chi nhánh không hợp lệ.");
        all.push(...data.data);
        if(all.length>=data.meta.total||!data.data.length)return all;
      }
      throw Error("Danh sách chi nhánh vượt giới hạn tải.");
    },
    async menu(branchId:Id,signal?:AbortSignal){return (await request<Menu>(`/catalog/menu?branchId=${encodeURIComponent(branchId)}`,"GET",undefined,signal)).data;},
    async product(branchId:Id,productId:Id,signal?:AbortSignal){return (await request<MenuProduct>(`/catalog/menu/products/${encodeURIComponent(productId)}?branchId=${encodeURIComponent(branchId)}`,"GET",undefined,signal)).data;},
    async quote(input:QuoteInput,signal?:AbortSignal,token?:string){return (await request<Quote>("/orders/quote","POST",input,signal,undefined,token)).data;},
    async createOrder(input:OrderInput,key:Id,token?:string){if(!isUuid(key))throw Error("Idempotency-Key không hợp lệ.");return (await request<ServerOrder>("/orders","POST",input,undefined,key,token)).data;}
  };
}
export function validateQuote(q:Quote,input:QuoteInput) {
  if(q?.branchId!==input.branchId||q.channel!=="ONLINE"||!Array.isArray(q.lines)||q.lines.length!==input.lines.length||!Array.isArray(input.lines)||![q.subtotalVnd,q.memberDiscountVnd,q.promotionDiscountVnd,q.shippingFeeVnd,q.totalVnd].every(isMoney))throw Error("Báo giá Backend không đúng hợp đồng.");
  // M01 is strictly POS-only; ONLINE must never carry a manual discount.
  if(q.manualDiscountVnd!==undefined&&q.manualDiscountVnd!==0)throw Error("Báo giá online có giảm giá thủ công không hợp lệ.");
  return q;
}
export function quoteSignature(q:Quote) {
  return JSON.stringify([q.member?.customerId??null,q.member?.tier??null,q.subtotalVnd,q.memberDiscountVnd,q.promotionDiscountVnd,q.manualDiscountVnd??0,q.shippingFeeVnd,q.totalVnd,q.lines.map(l=>[l.lineTotalVnd,l.snapshot?.unitPriceVnd,l.snapshot?.variantId,l.snapshot?.options])]);
}
export function quoteProblem(q:Quote) {
  if(!q.isValid||q.lines.some(l=>l.status!=="OK"||!isMoney(l.snapshot?.unitPriceVnd)))return q.lines.flatMap(l=>l.errors??[]).map(e=>e.message).filter(Boolean).join(" · ")||"Có món/tùy chọn không còn hợp lệ. Vui lòng chỉnh sửa giỏ hàng.";
  return "";
}
