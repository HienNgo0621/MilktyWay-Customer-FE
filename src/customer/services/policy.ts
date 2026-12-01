// D06/D07/D08: Management là nguồn cấu hình, không dùng giá tự đặt trong UI.
import snapshot from './managementSnapshot.json';
export const management = snapshot;
export const TOPPINGS = snapshot.toppings;
export const SUGAR = snapshot.sugar;
export const ICE = snapshot.ice;
export const TIERS = ['BRONZE','SILVER','GOLD','VIP'] as const;
export type Tier = typeof TIERS[number];
const rules = [snapshot.tiers.member,snapshot.tiers.silver,snapshot.tiers.gold,snapshot.tiers.vip];
export function tierIndex(points: number) {
  const p = Number.isFinite(points) ? Math.max(0, Math.floor(points)) : 0;
  return rules.reduce((n,r,i)=>p>=r.minPoints?i:n,0);
}
export function tierFromPoints(points:number): Tier { return TIERS[tierIndex(points)]; }
export function tierProgress(points:number) {
  const p=Number.isFinite(points)?Math.max(0,Math.floor(points)):0;
  const i=tierIndex(p), next=rules[i+1], floor=rules[i].minPoints;
  return {currentTier:TIERS[i],nextTier:next?TIERS[i+1]:null,pointsNeeded:next?next.minPoints-p:0,
    targetPoints:next?next.minPoints:floor,progressPercent:next?Math.round(100*(p-floor)/(next.minPoints-floor)):100,isMaxTier:!next};
}
// Giảm trực tiếp theo hạng (D06), KHÔNG có voucher hay campaign.
export function memberDiscount(subtotal:number,tier:Tier|null) {
  if(!tier || subtotal<=0) return 0;
  const rule=rules[TIERS.indexOf(tier)];
  return Math.min(subtotal, rule.flat+Math.round(subtotal*rule.percent/100));
}
export function unitPrice(base:number,size:string,toppings:readonly string[]) {
  if (!Number.isSafeInteger(base)||base<0||!(size==='M'||size==='L')) throw Error('Giá hoặc size không hợp lệ');
  if(new Set(toppings).size!==toppings.length) throw Error('Topping trùng');
  return base+snapshot.size[size]+toppings.reduce((sum,name)=>{
    const t=TOPPINGS.find(x=>x.name===name); if(!t) throw Error('Topping không còn bán'); return sum+t.price;
  },0);
}
export function normalizePhone(input:string) {
  const clean=input.replace(/[\s().-]/g,'');
  const p=clean.startsWith('+84')?'0'+clean.slice(3):clean;
  return /^0\d{9}$/.test(p)?p:'';
}
