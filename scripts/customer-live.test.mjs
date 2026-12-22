// Contract and safety checks without accessing a real Backend or creating real orders.
import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
const load=async(path)=>{
 const r=await build({entryPoints:[path],bundle:true,platform:"node",format:"esm",write:false});
 return import("data:text/javascript;base64,"+Buffer.from(r.outputFiles[0].text).toString("base64"));
};
const api=await load("src/customer/services/liveApi.ts");
const adapters=await load("src/customer/services/liveAdapters.ts");
const session=await load("src/customer/services/liveSession.ts");
const B="11111111-1111-4111-8111-111111111111",P="22222222-2222-4222-8222-222222222222",V="33333333-3333-4333-8333-333333333333",G="44444444-4444-4444-8444-444444444444",OPT="55555555-5555-4555-8555-555555555555",K="66666666-6666-4666-8666-666666666666",O="77777777-7777-4777-8777-777777777777";
const rawBranch={id:B,code:"CN01",name:"Test",address:"Test branch",isActive:true,acceptsOnline:true};
const rawVariant={id:V,sku:"TS01-M",sizeCode:"M",displayName:"Size M",priceVnd:39000,isAvailable:true};
const rawProduct={id:P,code:"TS01",name:"Test tea",description:"",type:"DRINK",categoryId:G,imageUrl:null,isFeatured:true,featuredRank:1,isAvailable:true,unavailableReason:null,priceFromVnd:39000,variants:[rawVariant],optionGroups:[{optionGroupId:G,code:"TOPPING",isRequired:false,minSelect:0,maxSelect:null,maxQuantityPerValue:2,values:[{optionValueId:OPT,code:"PEARL",isDefault:false,priceVnd:5000,isAvailable:true}]}]};
const menu={branch:rawBranch,categories:[{id:G,code:"TEA",name:"Tea"}],optionGroups:[{id:G,code:"TOPPING",name:"Topping",values:[{id:OPT,code:"PEARL",name:"Trân châu"}]}],products:[rawProduct]};
const product=adapters.toProduct(rawProduct,menu),branch=adapters.toBranch(rawBranch);
const item={id:"cart1",productId:P,variantId:V,sku:"TS01-M",name:"Test",size:"M",image:"",detail:"",sugar:"",ice:"",toppings:["Trân châu"],quantity:2,options:[{optionValueId:OPT,quantity:2}],unitPrice:49000,selected:true};
const qi={branchId:B,channel:"ONLINE",lines:[adapters.cartLine(item)]};
const quote={branchId:B,channel:"ONLINE",isValid:true,lines:[{status:"OK",quantity:2,lineTotalVnd:98000,snapshot:{unitPriceVnd:49000,variantId:V,options:[]}}],subtotalVnd:98000,memberDiscountVnd:0,promotionDiscountVnd:0,shippingFeeVnd:15000,totalVnd:113000};
const input={branchId:B,lines:[{...qi.lines[0],clientUnitPriceVnd:49000}],recipient:{name:"Test",phone:"0900001234",address:"123 Test Street"},note:"",paymentMethod:"COD",expectedTotalVnd:113000};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
test("UUID, catalog availability, variable price, null maxSelect and options",()=>{
 assert.equal(product.id,P);assert.equal(product.stock,null);assert.equal(product.price,39000);assert.equal(adapters.menuAvailable(product,branch),true);
 assert.equal(adapters.menuAvailable(product,adapters.toBranch({...rawBranch,acceptsOnline:false})),false);
 assert.equal(adapters.optionName(product,OPT),"Trân châu");
 assert.equal(adapters.localUnit(product,rawVariant,item.options),49000);
 assert.equal(adapters.selectionError(product,rawVariant,item.options,2),"");
 assert.notEqual(adapters.selectionError(product,rawVariant,[{optionValueId:OPT,quantity:3}],2),"");
 assert.throws(()=>adapters.cartLine({...item,variantId:"TS01"}));
 assert.deepEqual(qi.lines[0],{variantId:V,quantity:2,options:[{optionValueId:OPT,quantity:2}]});
});
test("API calls: actual endpoints, envelope, pagination, header, no demo or auth fallback",async()=>{
 const seen=[];
 const backend=api.createLiveApi("http://localhost:4000/api/v1",async(url,options)=>{
   seen.push([url,options]);
   if(url.includes("branches?"))return response({data:[rawBranch],meta:{page:1,pageSize:100,total:1}});
   if(url.includes("/catalog/menu/products/"))return response({data:rawProduct});
   if(url.includes("/catalog/menu?"))return response({data:menu});
   if(url.endsWith("/orders/quote"))return response({data:quote});
   return response({data:{id:O,code:"CN01-TEST"}},201);
 });
 assert.deepEqual(await backend.branches(),[rawBranch]);assert.equal((await backend.menu(B)).branch.id,B);
 assert.equal((await backend.product(B,P)).id,P);assert.equal((await backend.quote(qi)).totalVnd,113000);
 assert.equal((await backend.createOrder(input,K)).code,"CN01-TEST");
 assert.equal(seen[4][1].headers["Idempotency-Key"],K);assert.equal(seen[4][1].headers["X-Requested-With"],"MilktyWay");
 assert.equal(seen[4][1].credentials,"omit");assert.deepEqual(JSON.parse(seen[4][1].body),input);
 assert.throws(()=>api.apiBase(""));assert.throws(()=>api.apiBase("https://api.example.com/"));
 const fail=api.createLiveApi("http://localhost:4000/api/v1",async()=>response({error:{code:"OR_TOTAL_CHANGED",message:"Giá đổi",requestId:"req-1"}},409));
 await assert.rejects(()=>fail.createOrder(input,K),e=>e.status===409&&e.code==="OR_TOTAL_CHANGED");
 const net=api.createLiveApi("http://localhost:4000/api/v1",async()=>{throw Error("network lost")});await assert.rejects(()=>net.quote(qi),/network lost/);
});
test("server price and invalid quote behavior",()=>{
 assert.equal(api.quoteProblem(api.validateQuote(quote,qi)),"");
 assert.notEqual(api.quoteSignature(quote),api.quoteSignature({...quote,totalVnd:114000}));
 assert.throws(()=>api.validateQuote({...quote,totalVnd:null},qi));
 assert.match(api.quoteProblem({...quote,isValid:false,lines:[{status:"INVALID",errors:[{message:"Tạm hết"}]}]}),/Tạm hết/);
 assert.equal(adapters.serverPricedItems([item],{...quote,lines:[{...quote.lines[0],snapshot:{...quote.lines[0].snapshot,unitPriceVnd:50000}}]})[0].unitPrice,50000);
});
test("pending request retains key on retry, blocks changed recipient, no PII persisted",async()=>{
 const memory=new Map();
 Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)}});
 const base="http://localhost:4000/api/v1";
 session.writeCart(base,B,[item]);assert.equal(session.readCart(base).items[0].variantId,V);
 const first=await session.preparePending(base,input),second=await session.preparePending(base,input);
 assert.equal(first.key,second.key);assert.equal(first.digest,second.digest);
 assert(!JSON.stringify([...memory.values()]).includes("0900001234"));
 await assert.rejects(()=>session.preparePending(base,{...input,recipient:{...input.recipient,phone:"0900009999"}}),/Đơn trước/);
 session.clearPending(base);assert.equal(session.readPending(base),null);
});
test("confirmation normalized from server, not local order numbers or totals",()=>{
 const server={id:O,code:"CN01-261218-0001",branch:rawBranch,channel:"ONLINE",status:"PENDING_CONFIRMATION",paymentMethod:"COD",paymentStatus:"UNPAID",recipient:input.recipient,note:"",items:[{id:K,productId:P,variantId:V,sku:"TS01-M",productName:"Test",sizeCode:"M",quantity:2,unitPriceVnd:49000,options:[{optionGroupCode:"TOPPING",optionValueId:OPT,name:"Trân châu",quantity:2}]}],subtotalVnd:98000,memberDiscountVnd:0,promotionDiscountVnd:0,shippingFeeVnd:15000,totalVnd:113000,createdAt:"2026-12-18T15:00:00Z",timeline:[],cancelRequest:null};
 const order=adapters.toOrder(server);
 assert.equal(order.id,O);assert.equal(order.code,server.code);assert.equal(order.total,113000);assert.equal(order.items[0].variantId,V);assert.equal(order.status,"PENDING_CONFIRMATION");
 assert.throws(()=>adapters.toOrder({...server,id:"IV-DEMO"}));
});
