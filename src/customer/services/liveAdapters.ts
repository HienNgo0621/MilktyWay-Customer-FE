import type { Branch, Product, CartItem, Order } from "../data";
import { isMoney,isUuid,type ApiBranch,type Menu,type MenuProduct,type Variant,type Selection,type Line,type ServerOrder,type Quote } from "./liveApi";
export function toBranch(b:ApiBranch):Branch {
  if(!isUuid(b.id)||typeof b.name!=="string")throw Error("Chi nhánh Backend không đúng định dạng.");
  // Zones are descriptive only: BE /orders/quote is still the actual shipping-price authority.
  const zones=Array.isArray(b.deliveryZones)?b.deliveryZones.filter(z=>z&&z.isActive===true&&z.branchId===b.id&&isUuid(z.id)&&typeof z.name==="string"&&z.name.trim()&&typeof z.areaCode==="string"&&isMoney(z.feeVnd)):undefined;
  return {id:b.id,name:b.name,area:b.code,address:b.address??"",open:b.isActive===true&&b.acceptsOnline===true,unavailable:[],...(typeof b.phone==="string"&&b.phone.trim()?{phone:b.phone.trim()}:{}),...(typeof b.operatingHours==="string"&&b.operatingHours.trim()?{operatingHours:b.operatingHours.trim()}:{}),...(zones?{deliveryZones:zones}:{})};
}
export function toProduct(p:MenuProduct,menu:Menu):Product {
  if(!isUuid(p.id)||!Array.isArray(p.variants)||!Array.isArray(p.optionGroups))throw Error("Sản phẩm Backend không đúng định dạng.");
  let image="/milktyway-placeholder.svg";
  if(p.imageUrl&&/^https?:\/\//i.test(p.imageUrl))image=p.imageUrl;
  return {id:p.id,sku:p.code,name:p.name,category:p.categoryId,price:p.priceFromVnd??0,image,description:p.description??"",stock:null,badge:p.isFeatured?"Nổi bật":undefined,live:p,liveGroups:menu.optionGroups};
}
export function menuAvailable(product:Product,branch:Branch|null){
  return !!branch?.open&&product.live?.isAvailable===true&&product.live.variants.some(v=>v.isAvailable&&isMoney(v.priceVnd));
}
export function optionName(product:Product,id:string){
  return product.liveGroups?.flatMap(g=>g.values).find(v=>v.id===id)?.name??product.live?.optionGroups.flatMap(g=>g.values).find(v=>v.optionValueId===id)?.code??id;
}
export function groupName(product:Product,id:string,code:string){
  return product.liveGroups?.find(g=>g.id===id)?.name??code;
}
export function defaultSelections(product:Product):Record<string,number>{
  const selections:Record<string,number>={};
  for(const g of product.live?.optionGroups??[]){
    const available=g.values.filter(v=>v.isAvailable&&isMoney(v.priceVnd));
    const defaults=available.filter(v=>v.isDefault).slice(0,g.maxSelect??20);
    for(const v of defaults)selections[v.optionValueId]=1;
    for(const v of available){if(g.values.filter(v=>selections[v.optionValueId]).length>=Math.max(g.minSelect,g.isRequired?1:0))break;selections[v.optionValueId]=1;}
  }
  return selections;
}
export function selectionError(product:Product,variant:Variant|undefined,options:Selection[],quantity:number){
  if(!product.live?.isAvailable||!variant?.isAvailable||!isUuid(variant.id)||!isMoney(variant.priceVnd))return "Size/món không còn bán.";
  if(!Number.isInteger(quantity)||quantity<1||quantity>20)return "Số lượng phải từ 1 đến 20.";
  if(options.length>20||new Set(options.map(o=>o.optionValueId)).size!==options.length)return "Tối đa 20 tùy chọn, không được trùng.";
  for(const g of product.live.optionGroups){
    const selected=options.filter(o=>g.values.some(v=>v.optionValueId===o.optionValueId));
    const min=Math.max(g.minSelect,g.isRequired?1:0);
    if(selected.length<min||selected.length>(g.maxSelect??20))return `Vui lòng chọn đúng số lượng cho ${groupName(product,g.optionGroupId,g.code)} (${min}–${g.maxSelect??20}).`;
    for(const o of selected){const v=g.values.find(v=>v.optionValueId===o.optionValueId)!;if(!isUuid(o.optionValueId)||!v.isAvailable||!isMoney(v.priceVnd)||!Number.isInteger(o.quantity)||o.quantity<1||o.quantity>Math.min(10,g.maxQuantityPerValue))return "Tùy chọn không hợp lệ hoặc tạm hết.";}
  }
  if(options.some(o=>!product.live!.optionGroups.some(g=>g.values.some(v=>v.optionValueId===o.optionValueId))))return "Tùy chọn không thuộc món.";
  return "";
}
export function localUnit(product:Product,variant:Variant|undefined,options:Selection[]){
  if(!variant||!isMoney(variant.priceVnd))return null;
  let price=variant.priceVnd;
  for(const o of options){const v=product.live?.optionGroups.flatMap(g=>g.values).find(v=>v.optionValueId===o.optionValueId);if(!v||!isMoney(v.priceVnd))return null;price+=v.priceVnd*o.quantity;}
  return price;
}
export function cartLine(item:CartItem,includePrice=false):Line {
  if(!isUuid(item.variantId)||!Array.isArray(item.options)||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>20||item.options.length>20||item.options.some(o=>!isUuid(o.optionValueId)||!Number.isInteger(o.quantity)||o.quantity<1||o.quantity>10))throw Error("Giỏ hàng có dữ liệu không hợp lệ. Hãy chỉnh sửa món.");
  return {variantId:item.variantId,quantity:item.quantity,options:item.options.map(o=>({optionValueId:o.optionValueId,quantity:o.quantity})),...(includePrice?{clientUnitPriceVnd:item.unitPrice}:{})};
}
const allowedStatuses=["AWAITING_PAYMENT","PENDING_CONFIRMATION","CONFIRMED","PREPARING","READY","DELIVERING","COMPLETED","CANCELLED"] as const;
export function toOrder(o:ServerOrder):Order {
  if(!isUuid(o?.id)||typeof o.code!=="string"||o.channel!=="ONLINE"||!["COD","MOMO","BANK_TRANSFER"].includes(o.paymentMethod)||!o.recipient||!Array.isArray(o.items)||!allowedStatuses.includes(o.status as typeof allowedStatuses[number])||![o.subtotalVnd,o.memberDiscountVnd,o.promotionDiscountVnd,o.shippingFeeVnd,o.totalVnd].every(isMoney))throw Error("Backend trả dữ liệu đơn chưa đúng hợp đồng. Hãy thử lại cùng yêu cầu, không tạo đơn mới.");
  if(o.manualDiscountVnd!==undefined&&o.manualDiscountVnd!==0)throw Error("Đơn online có giảm giá thủ công không hợp lệ; kiểm tra lại cùng mã yêu cầu.");
  const paymentStatus:Order["paymentStatus"]=o.paymentStatus==="PAID"?"PAID":o.paymentStatus==="REFUNDED"?"REFUNDED":o.paymentStatus==="PARTIALLY_REFUNDED"?"REFUND_PENDING":o.paymentStatus==="VOIDED"?"FAILED":"UNPAID";
  return {id:o.id,code:o.code,backendStatus:o.status,backendPaymentStatus:o.paymentStatus,createdAt:o.createdAt,name:o.recipient.name,phone:o.recipient.phone,address:o.recipient.address,note:o.note,branchId:o.branch.id,branchName:o.branch.name,items:o.items.map(i=>({id:i.id,productId:i.productId,variantId:i.variantId,sku:i.sku,name:i.productName,image:"/milktyway-placeholder.svg",detail:[i.sizeCode,...i.options.map(v=>v.name+(v.quantity>1?` ×${v.quantity}`:""))].join(" · "),size:i.sizeCode,sugar:i.options.find(v=>v.optionGroupCode==="SUGAR")?.name??"",ice:i.options.find(v=>v.optionGroupCode==="ICE")?.name??"",toppings:i.options.filter(v=>v.optionGroupCode==="TOPPING").map(v=>v.name),options:i.options.map(v=>({optionValueId:v.optionValueId,quantity:v.quantity})),unitPrice:i.unitPriceVnd,quantity:i.quantity,selected:true})),subtotal:o.subtotalVnd,discount:o.memberDiscountVnd+o.promotionDiscountVnd,shipping:o.shippingFeeVnd,total:o.totalVnd,payment:o.paymentMethod==="COD"?"Thanh toán khi nhận hàng (COD)":o.paymentMethod==="MOMO"?"MoMo (mô phỏng)":"Chuyển khoản (mô phỏng)",paymentMethod:o.paymentMethod,paymentStatus,status:o.status as Order["status"],statusHistory:(o.timeline??[]).filter(e=>allowedStatuses.includes(e.toStatus as typeof allowedStatuses[number])).map(e=>({at:e.at,note:e.note,status:e.toStatus as Order["status"]})),actionRequests:o.cancelRequest?[{id:o.cancelRequest.id,type:"CANCEL",reason:o.cancelRequest.reason,createdAt:o.cancelRequest.createdAt,requestStatus:o.cancelRequest.status}]:[],complaints:[]};
}
export function serverPricedItems(items:CartItem[],q:Quote):CartItem[]{
  return items.map((item,i)=>({...item,unitPrice:q.lines[i]?.snapshot?.unitPriceVnd??item.unitPrice}));
}
