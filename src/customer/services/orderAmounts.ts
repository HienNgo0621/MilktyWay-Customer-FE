// BE main cbca3ec6: M01 manual POS discounts are in the customer order projection.
// RET-01..06 are staff-only; customers may read refund ledger entries via Payments.
import {isMoney,isUuid} from './liveApi';
import type {CustomerOrder,Payment} from './customerApi';
type Amounts=Pick<CustomerOrder,'subtotalVnd'|'memberDiscountVnd'|'promotionDiscountVnd'|'manualDiscountVnd'|'shippingFeeVnd'|'totalVnd'>;
export function orderAmounts(order:Amounts){
  const manual=order.manualDiscountVnd===undefined?0:order.manualDiscountVnd;
  const other=order.memberDiscountVnd+order.promotionDiscountVnd;
  if(![order.subtotalVnd,order.memberDiscountVnd,order.promotionDiscountVnd,manual,order.shippingFeeVnd,order.totalVnd,other].every(isMoney)||
     order.totalVnd!==Math.max(0,order.subtotalVnd-other-manual+order.shippingFeeVnd)){
    throw Error('Tổng tiền chi tiết đơn không khớp dữ liệu Backend. Vui lòng tải lại hoặc cập nhật BE.');
  }
  return {otherDiscountVnd:other,manualDiscountVnd:manual,totalVnd:order.totalVnd};
}
type ItemAmount=Pick<CustomerOrder['items'][number],'unitPriceVnd'|'quantity'|'lineTotalVnd'>;
export function orderLineAmount(item:ItemAmount){
  // lineTotalVnd is the immutable pre-discount line total from BE, not a current menu price.
  const value=item.lineTotalVnd===undefined?item.unitPriceVnd*item.quantity:item.lineTotalVnd;
  if(!isMoney(value))throw Error('Thành tiền sản phẩm từ Backend không hợp lệ.');
  return value;
}
export function validateOrderAmounts(order:CustomerOrder){
  orderAmounts(order);
  order.items.forEach(orderLineAmount);
  return order;
}
export function refundTotalFromPayments(rows:Payment[],orderId:string):number|null{
  // LOOKUP never calls this endpoint; summary payments have no refund arrays.
  // Missing/malformed ledger data is unknown, not a zero refund.
  if(!Array.isArray(rows))return null;
  const paymentIds=new Set<string>(),refundIds=new Set<string>();
  let total=0;
  for(const p of rows){
    if(!p||p.orderId!==orderId||!isUuid(p.id)||paymentIds.has(p.id)||!isMoney(p.amountVnd)||!Array.isArray(p.refunds))return null;
    paymentIds.add(p.id);
    let paymentTotal=0;
    for(const r of p.refunds){
      if(!r||!isUuid(r.id)||refundIds.has(r.id)||r.paymentId!==p.id||!isMoney(r.amountVnd)||r.amountVnd===0)return null;
      refundIds.add(r.id);
      paymentTotal+=r.amountVnd;
    }
    if(!isMoney(paymentTotal)||paymentTotal>p.amountVnd)return null;
    total+=paymentTotal;
  }
  return isMoney(total)?total:null;
}
