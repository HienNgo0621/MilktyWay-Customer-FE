import {useState} from "react";
import {Minus,Plus,X} from "lucide-react";
import {money,type Product,type CartItem} from "./data";
import {defaultSelections,groupName,optionName,localUnit,selectionError} from "./services/liveAdapters";
import {isMoney,type Variant,type Selection} from "./services/liveApi";
// Same dialog markup/classes as the existing ProductDialog; choices are server-configured.
export default function LiveProductDialog({product,initial,onClose,onAdd}:{product:Product;initial:CartItem|null;onClose:()=>void;onAdd:(p:Product,v:Variant,o:Selection[],q:number)=>void}){
 const variants=product.live?.variants??[];
 const [variantId,setVariantId]=useState(()=>variants.find(v=>v.id===initial?.variantId&&v.isAvailable)?.id??variants.find(v=>v.isAvailable&&isMoney(v.priceVnd))?.id??"");
 const [chosen,setChosen]=useState<Record<string,number>>(()=>initial?.options?Object.fromEntries(initial.options.map(o=>[o.optionValueId,o.quantity])):defaultSelections(product));
 const [quantity,setQuantity]=useState(initial?.quantity??1);
 const selected=Object.entries(chosen).filter(([,quantity])=>quantity>0).map(([optionValueId,quantity])=>({optionValueId,quantity}));
 const variant=variants.find(v=>v.id===variantId);
 const price=localUnit(product,variant,selected);
 const error=selectionError(product,variant,selected,quantity);
 return <div className="overlay" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
  <section className="dialog product-dialog" role="dialog" aria-modal="true" aria-labelledby="live-product-title">
   <div className="dialog-header"><h2 id="live-product-title">{initial?"Chỉnh sửa món":"Tùy chỉnh món"}</h2><button className="icon-button" onClick={onClose} aria-label="Đóng"><X/></button></div>
   <div className="product-dialog-content">
    <img className="dialog-product-image" src={product.image} alt={product.name} onError={e=>{if(!e.currentTarget.src.endsWith("/milktyway-placeholder.svg"))e.currentTarget.src="/milktyway-placeholder.svg"}}/>
    <div className="dialog-product-heading"><div><h3>{product.name}</h3><p>{product.description}</p></div><b>{price===null?"—":money(price)}</b></div>
    <div className="option-group"><div className="option-title"><b>Kích cỡ</b><small>Chọn size phù hợp</small></div>
     <div className="choice-row wrap">{variants.map(v=><button key={v.id} disabled={!v.isAvailable||!isMoney(v.priceVnd)} className={v.id===variantId?"choice active":"choice"} onClick={()=>setVariantId(v.id)}>{v.displayName||v.sizeCode}{v.priceVnd!==null?` · ${money(v.priceVnd)}`:""}{!v.isAvailable?" · Tạm hết":""}</button>)}</div>
    </div>
    {!!product.live?.comboItems?.length&&<div className="option-group"><div className="option-title"><b>Thành phần combo</b></div>{product.live.comboItems.map((x,i)=><p key={i}>{x.quantity} × {x.productName}</p>)}</div>}
    {product.live?.optionGroups.map(g=>{
       const name=groupName(product,g.optionGroupId,g.code),min=Math.max(g.minSelect,g.isRequired?1:0),max=g.maxSelect??20,single=g.maxSelect===1;
       const count=g.values.filter(v=>chosen[v.optionValueId]>0).length;
       const change=(id:string,q:number)=>setChosen(old=>{const next={...old};if(single&&q>0)for(const v of g.values)delete next[v.optionValueId];if(q>0)next[id]=q;else delete next[id];return next});
       return <div key={g.optionGroupId} className="option-group">
        <div className="option-title"><b>{name}</b><small>{min>0?`Chọn ${min}–${max}`:`Tùy chọn (tối đa ${max})`}</small></div>
        {single?<div className="choice-row wrap">{g.values.map(v=><button key={v.optionValueId} className={chosen[v.optionValueId]?"choice active":"choice"} disabled={!v.isAvailable||!isMoney(v.priceVnd)} onClick={()=>change(v.optionValueId,chosen[v.optionValueId]&&min===0?0:1)}>{optionName(product,v.optionValueId)}{v.priceVnd?` +${money(v.priceVnd)}`:""}{!v.isAvailable?" · Tạm hết":""}</button>)}</div>:
        g.values.map(v=><div className="topping-row" key={v.optionValueId}><span><b>{optionName(product,v.optionValueId)}{!v.isAvailable?" · Tạm hết":""}</b><small>{v.priceVnd!==null?`+${money(v.priceVnd)}`:"Chưa có giá"}</small></span>
          {g.maxQuantityPerValue>1&&chosen[v.optionValueId]>0?<div className="quantity-control"><button onClick={()=>change(v.optionValueId,chosen[v.optionValueId]-1)} aria-label="Giảm tùy chọn"><Minus size={14}/></button><b>{chosen[v.optionValueId]}</b><button disabled={!v.isAvailable||chosen[v.optionValueId]>=Math.min(g.maxQuantityPerValue,10)} onClick={()=>change(v.optionValueId,chosen[v.optionValueId]+1)} aria-label="Tăng tùy chọn"><Plus size={14}/></button></div>:
          <input aria-label={optionName(product,v.optionValueId)} type="checkbox" checked={!!chosen[v.optionValueId]} disabled={!chosen[v.optionValueId]&&(!v.isAvailable||!isMoney(v.priceVnd)||count>=max)} onChange={e=>change(v.optionValueId,e.target.checked?1:0)}/>}
          </div>)}
         {/* Let an edited cart drop a no-longer-listed value rather than silently replacing it. */}
        </div>;
    })}
    {!!selected.filter(o=>!product.live?.optionGroups.some(g=>g.values.some(v=>v.optionValueId===o.optionValueId))).length&&<button className="btn btn-soft" onClick={()=>setChosen(defaultSelections(product))}>Chọn lại tùy chọn hiện có</button>}
    {error&&<p className="demo-warning" role="status">{error}</p>}
    <div className="dialog-bottom"><div className="quantity-control"><button onClick={()=>setQuantity(q=>Math.max(1,q-1))} aria-label="Giảm số lượng"><Minus size={16}/></button><b>{quantity}</b><button onClick={()=>setQuantity(q=>Math.min(20,q+1))} aria-label="Tăng số lượng"><Plus size={16}/></button></div><button className="btn btn-primary dialog-add" disabled={!!error||price===null} onClick={()=>{if(!error&&variant&&price!==null)onAdd(product,variant,selected,quantity)}}>{initial?"Lưu thay đổi":"Thêm vào giỏ"} · {price===null?"—":money(price*quantity)}</button></div>
   </div>
  </section>
 </div>
}
