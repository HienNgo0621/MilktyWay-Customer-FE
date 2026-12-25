import {createContext,useContext,useState,useEffect,type ReactNode} from 'react';
import {setSession,getPreferences,savePreferences,type Preferences,type Address} from './accountStore';
import type {MemberProfile} from '../data';
import {normalizePhone} from '../services/policy';

import type {LivePreferences} from './useLivePreferences';
export type Account = {livePreferences?:LivePreferences;phone:string;displayName?:string;member:MemberProfile|null;preferences:Preferences;login:(phone:string,initialAddress?:Address)=>void;logout:()=>void;update:(p:Preferences)=>void;toggleFavorite:(sku:string)=>void;saveProfile:(member:MemberProfile)=>void};
const Context=createContext<Account|null>(null);
export function useAccount(){const ctx=useContext(Context);if(!ctx)throw Error('Missing AccountProvider');return ctx;}
// D02: phiên demo chỉ phục vụ prototype. Không dùng làm ranh giới bảo mật production.
export function AccountProvider({members,onSave,phone,setPhone,children}:{members:MemberProfile[];onSave:(m:MemberProfile)=>void;phone:string;setPhone:(p:string)=>void;children:ReactNode}){
 const [preferences,setPreferences]=useState(()=>getPreferences(phone));
 const member=members.find(m=>normalizePhone(m.phone)===phone)||null;
 useEffect(()=>{if(phone&&!member){setSession('');setPhone('');setPreferences(getPreferences(''));}},[phone,member]);
 // UI v3: registration address is optional; preserve existing saved addresses.
 const login=(value:string,initialAddress?:Address)=>{const p=normalizePhone(value);if(!p)throw Error('SĐT không hợp lệ');let next=getPreferences(p);if(initialAddress&&!next.addresses.length){next={...next,addresses:[initialAddress],defaultAddressId:initialAddress.id};savePreferences(p,next);}setSession(p);setPreferences(next);setPhone(p);};
 const logout=()=>{setSession('');setPhone('');setPreferences(getPreferences(''));};
 const update=(next:Preferences)=>{savePreferences(phone,next);setPreferences(next);};
 const toggleFavorite=(sku:string)=>{if(!phone)return;update({...preferences,favorites:preferences.favorites.includes(sku)?preferences.favorites.filter(s=>s!==sku):[...preferences.favorites,sku]});};
 return <Context.Provider value={{phone,member,preferences,login,logout,update,toggleFavorite,saveProfile:onSave}}>{children}</Context.Provider>;
}

export function AccountValueProvider({value,children}:{value:Account;children:ReactNode}){return <Context.Provider value={value}>{children}</Context.Provider>;}
