// Live account contract, BE main 8e3ea25. Never derive saved records from demo data.
import {isUuid} from './liveApi';
export type AddressFields={label:string;recipientName:string;phone:string;address:string};
export type ServerAddress=AddressFields & {id:string;isDefault:boolean;createdAt:string;updatedAt:string};
export type Favorite={productId:string;code:string;name:string;imageUrl:string|null;availability:'AVAILABLE'|'UNAVAILABLE_AT_BRANCH'|'DISCONTINUED';addedAt:string};
export type Tier='BRONZE'|'SILVER'|'GOLD'|'VIP';
export type Loyalty={points:number;tier:Tier;nextTier:{tier:Tier;minPoints:number;pointsNeeded:number}|null;progressPercent:number;benefit:{flatDiscountVnd:number;discountPercent:number};tiers:{tier:Tier;minPoints:number;maxPoints:number|null;flatDiscountVnd:number;discountPercent:number}[];asOf:string};
export type LoyaltyTransaction={id:string;type:'EARN'|'REVOKE'|'REDEEM'|'ADJUST';points:number;balanceAfter:number;note:string;expiresAt:string|null;createdAt:string;order:{id:string;code:string;totalVnd:number}|null};
export const complaintCategories={PRODUCT_QUALITY:'Chất lượng món',WRONG_ITEM:'Sai món',MISSING_ITEM:'Thiếu món',DELIVERY:'Giao hàng',SERVICE:'Dịch vụ',PAYMENT:'Thanh toán',OTHER:'Khác'} as const;
export type ComplaintCategory=keyof typeof complaintCategories;
export type Complaint={id:string;order:{id:string;code:string};branch:{id:string;name:string};category:ComplaintCategory;content:string;status:'OPEN'|'RESOLVED'|'REJECTED';response:string|null;respondedAt:string|null;createdAt:string};
export type ComplaintInput={orderId:string;category:ComplaintCategory;content:string};
export const tierLabel=(tier:Tier)=>({BRONZE:'Thành viên',SILVER:'Bạc',GOLD:'Vàng',VIP:'VIP'}[tier]??tier);
export function addressesView(rows:ServerAddress[]){
 if(!Array.isArray(rows)||rows.some(a=>!isUuid(a.id)||typeof a.recipientName!=='string'||typeof a.address!=='string'||typeof a.label!=='string'||typeof a.phone!=='string'||typeof a.isDefault!=='boolean')||new Set(rows.map(x=>x.id)).size!==rows.length||rows.filter(x=>x.isDefault).length!==Number(rows.length>0))throw Error('Sổ địa chỉ Backend không hợp lệ.');
 return {addresses:rows.map(x=>({id:x.id,label:x.label,name:x.recipientName,phone:x.phone,address:x.address})),defaultAddressId:rows.find(x=>x.isDefault)?.id??null};
}
export function favoritesView(rows:Favorite[]){
 if(!Array.isArray(rows)||rows.some(x=>!isUuid(x.productId)||typeof x.name!=='string'||!['AVAILABLE','UNAVAILABLE_AT_BRANCH','DISCONTINUED'].includes(x.availability))||new Set(rows.map(x=>x.productId)).size!==rows.length)throw Error('Danh sách yêu thích Backend không hợp lệ.');
 return rows;
}
export function validateLoyalty(row:Loyalty){
 if(!row||!Number.isSafeInteger(row.points)||row.points<0||!['BRONZE','SILVER','GOLD','VIP'].includes(row.tier)||!Number.isFinite(row.progressPercent)||row.progressPercent<0||row.progressPercent>100||!row.benefit||!Array.isArray(row.tiers))throw Error('Thông tin điểm Backend không hợp lệ.');
 return row;
}
