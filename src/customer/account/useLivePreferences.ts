import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {CustomerClient} from '../services/customerApi';
import {addressesView,type ServerAddress,type Favorite,type AddressFields} from '../services/accountApiTypes';
import {messageOf} from '../services/liveApi';
import type {Address} from './accountStore';

type Snapshot<T>={owner:string;rows:T[];status:'loading'|'ready'|'error';error:string};
function useOwnerRows<T>(owner:string,load:(signal:AbortSignal)=>Promise<T[]>){
 const [snapshot,setSnapshot]=useState<Snapshot<T>>({owner:'',rows:[],status:'loading',error:''});
 const [busyOwner,setBusyOwner]=useState('');
 const current=useRef(owner);current.current=owner;
 const seq=useRef(0),request=useRef<AbortController|null>(null),lock=useRef<{owner:string}|null>(null);
 const refresh=useCallback(async()=>{
   if(!owner||current.current!==owner)return;
   const generation=++seq.current;request.current?.abort();const c=new AbortController();request.current=c;
   setSnapshot(old=>({owner,rows:old.owner===owner?old.rows:[],status:'loading',error:''}));
   try{const rows=await load(c.signal);if(current.current===owner&&generation===seq.current&&!c.signal.aborted)setSnapshot({owner,rows,status:'ready',error:''});}
   catch(e){if(current.current===owner&&generation===seq.current&&!c.signal.aborted)setSnapshot({owner,rows:[],status:'error',error:messageOf(e)});}
 },[owner,load]);
 useEffect(()=>{void refresh();return()=>{++seq.current;request.current?.abort();};},[refresh]);
 async function mutate<R>(action:()=>Promise<R>){
   if(!owner||current.current!==owner)throw Error('Phiên hội viên đã thay đổi.');
   if(snapshot.owner!==owner||snapshot.status!=='ready')throw Error('Chưa tải được dữ liệu. Vui lòng tải lại.');
   if(lock.current?.owner===owner)throw Error('Đang lưu thay đổi, vui lòng chờ.');
   const ticket={owner};lock.current=ticket;setBusyOwner(owner);
   try{
     const result=await action();
     if(current.current!==owner)throw Error('Phiên hội viên đã thay đổi.');
     // A successful write is authoritative; a failed reload is surfaced separately, never replays a POST.
     await refresh();
     if(current.current!==owner)throw Error('Phiên hội viên đã thay đổi.');
     return result;
   }catch(e){if(current.current===owner)await refresh();throw e;}
   finally{if(lock.current===ticket){lock.current=null;setBusyOwner('');}}
 }
 const matched=!!owner&&snapshot.owner===owner;
 return {rows:matched?snapshot.rows:[],status:matched?snapshot.status:owner?'loading' as const:'ready' as const,error:matched?snapshot.error:'',busy:busyOwner===owner&&!!owner,refresh,mutate};
}
const fields=(row:Omit<Address,'id'>):AddressFields=>({label:row.label,recipientName:row.name,phone:row.phone,address:row.address});
export function useLivePreferences(client:CustomerClient,owner:string){
 const loadAddresses=useCallback((signal:AbortSignal)=>client.addresses(signal),[client]);
 const loadFavorites=useCallback((signal:AbortSignal)=>client.favorites(undefined,signal),[client]);
 const a=useOwnerRows<ServerAddress>(owner,loadAddresses),f=useOwnerRows<Favorite>(owner,loadFavorites);
 const addressPrefs=useMemo(()=>addressesView(a.rows),[a.rows]);
 return {
   preferences:{...addressPrefs,favorites:f.rows.map(x=>x.productId)},
   addressStatus:a.status,addressError:a.error,addressBusy:a.busy,refreshAddresses:a.refresh,
   favoriteStatus:f.status,favoriteError:f.error,favoriteBusy:f.busy,refreshFavorites:f.refresh,favorites:f.rows,
   async addAddress(row:Omit<Address,'id'>,isDefault:boolean){const result=await a.mutate(()=>client.addAddress({...fields(row),isDefault}));return {id:result.id,label:result.label,name:result.recipientName,phone:result.phone,address:result.address};},
   async editAddress(id:string,row:Omit<Address,'id'>){await a.mutate(()=>client.updateAddress(id,fields(row)));},
   async defaultAddress(id:string){await a.mutate(()=>client.updateAddress(id,{isDefault:true}));},
   async deleteAddress(id:string){await a.mutate(()=>client.deleteAddress(id));},
   async toggleFavorite(id:string){await f.mutate(()=>f.rows.some(x=>x.productId===id)?client.removeFavorite(id):client.addFavorite(id));},
 };
}
export type LivePreferences=ReturnType<typeof useLivePreferences>;
