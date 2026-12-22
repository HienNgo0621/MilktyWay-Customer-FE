import {useEffect,useState,useMemo} from "react";
import {createLiveApi,validateQuote,quoteProblem,messageOf,type Menu,type Quote,type QuoteInput} from "./liveApi";
import {toBranch,toProduct,cartLine} from "./liveAdapters";
import type {Branch,CartItem} from "../data";
import {apiUrl,modeError} from "./mode";
export const liveApi=createLiveApi(apiUrl);
export function useLiveCatalog(selectedBranchId:string){
  const [branches,setBranches]=useState<Branch[]>([]);
  const [branchError,setBranchError]=useState("");
  const [branchLoading,setBranchLoading]=useState(true);
  const [version,setVersion]=useState(0);
  const refresh=()=>setVersion(v=>v+1);
  useEffect(()=>{
    const abort=new AbortController();
    setBranchLoading(true);
    setBranchError("");
    (async()=>{if(modeError)throw Error(modeError);return liveApi.branches(abort.signal)})()
      .then(rows=>{if(!abort.signal.aborted)setBranches(rows.map(toBranch));})
      .catch(e=>{if(!abort.signal.aborted){setBranches([]);setBranchError(messageOf(e));}})
      .finally(()=>{if(!abort.signal.aborted)setBranchLoading(false);});
    return ()=>abort.abort();
  },[version]);
  useEffect(()=>{const interval=window.setInterval(refresh,30000);window.addEventListener("focus",refresh);return()=>{window.clearInterval(interval);window.removeEventListener("focus",refresh)}},[]);
  const branch=branches.find(b=>b.id===selectedBranchId)??null;
  const menuBranchId=branch?.id??(selectedBranchId?"":branches.find(b=>b.open)?.id??"");
  const [menuState,setMenuState]=useState<{id:string;menu:Menu|null;loading:boolean;error:string}>({id:"",menu:null,loading:false,error:""});
  useEffect(()=>{
    if(!menuBranchId){setMenuState({id:"",menu:null,loading:false,error:""});return;}
    const abort=new AbortController();
    setMenuState(old=>({id:menuBranchId,menu:old.id===menuBranchId?old.menu:null,loading:true,error:""}));
    liveApi.menu(menuBranchId,abort.signal).then(menu=>{
      if(menu?.branch?.id!==menuBranchId||!Array.isArray(menu.products)||!Array.isArray(menu.categories)||!Array.isArray(menu.optionGroups))throw Error("Menu không đúng hợp đồng Backend.");
      // Validate before committing state so a malformed response cannot crash the view.
      menu.products.forEach(p=>toProduct(p,menu));
      if(!abort.signal.aborted)setMenuState({id:menuBranchId,menu,loading:false,error:""});
    }).catch(e=>{if(!abort.signal.aborted)setMenuState({id:menuBranchId,menu:null,loading:false,error:messageOf(e)});});
    return()=>abort.abort();
  },[menuBranchId,version]);
  const current=menuState.id===menuBranchId?menuState.menu:null;
  const products=useMemo(()=>current?.products.map(p=>toProduct(p,current))??[],[current]);
  const labels=useMemo(()=>Object.fromEntries([["all","Tất cả"],...(current?.categories.map(c=>[c.id,c.name])??[])]),[current]);
  const error=branchError||(menuState.id===menuBranchId?menuState.error:"");
  const loading=branchLoading||!!menuBranchId&&(menuState.id!==menuBranchId||menuState.loading);
  // If catalog has been refreshed and no longer accepts online orders, disable checkout.
  const usable=!!branch?.open&&current?.branch.id===branch.id&&current.branch.acceptsOnline===true&&!error;
  return {branch,branches,products,labels,menu:current,error,loading,usable,refresh};
}
export function useLiveQuote(branch:Branch|null,items:CartItem[],usable:boolean,menuRevision?:string,actorKey="",getToken?:()=>Promise<string>,authReady=true){
  let input:QuoteInput|null=null,error="";
  if(items.length&&branch&&usable&&authReady){try{
    if(items.length>50)throw Error("Tối đa 50 dòng món trong mỗi đơn.");
    input={branchId:branch.id,channel:"ONLINE",lines:items.map(i=>cartLine(i))};
  }catch(e){error=messageOf(e);}}
  else if(items.length)error="Chọn chi nhánh đang nhận đơn trước khi tính tiền.";
  const key=input?JSON.stringify({input,menuRevision:menuRevision??"",actorKey}):"";
  const [version,setVersion]=useState(0);
  const [state,setState]=useState<{key:string;version:number;quote:Quote|null;error:string;loading:boolean}>({key:"",version:0,quote:null,error:"",loading:false});
  useEffect(()=>{
    if(!key)return;
    const abort=new AbortController();
    setState({key,version,quote:null,error:"",loading:true});
    const timer=setTimeout(()=>{
      const request=(JSON.parse(key) as {input:QuoteInput}).input;
      (async()=>liveApi.quote(request,abort.signal,getToken?await getToken():undefined))().then(q=>{
        validateQuote(q,request);
        if(!abort.signal.aborted)setState({key,version,quote:q,error:quoteProblem(q),loading:false});
      }).catch(e=>{if(!abort.signal.aborted)setState({key,version,quote:null,error:messageOf(e),loading:false});});
    },200);
    return()=>{clearTimeout(timer);abort.abort();};
  },[key,version]);
  const current=!!key&&state.key===key&&state.version===version;
  const quote=current?state.quote:null;
  return {input,quote,error:error||(current?state.error:""),loading:!!key&&(!current||state.loading),refresh:()=>setVersion(v=>v+1)};
}
