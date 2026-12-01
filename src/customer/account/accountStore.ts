// D02/D11/D12: local demo only. Không lưu mật khẩu hay token thật.
import { normalizePhone } from '../services/policy';
export type Address = {id:string;label:string;name:string;phone:string;address:string};
export type Preferences = {addresses:Address[];defaultAddressId:string|null;favorites:string[]};
const SESSION='MilktyWay-demo-account-v1';
const KEY='MilktyWay-demo-preferences-v1:';
export function getSession(){ try{return normalizePhone(sessionStorage.getItem(SESSION)||'');}catch{return '';}}
export function setSession(phone:string){if(phone) sessionStorage.setItem(SESSION,phone);else sessionStorage.removeItem(SESSION);}
export function getPreferences(phone:string):Preferences {
  const empty:Preferences={addresses:[],defaultAddressId:null,favorites:[]};
  if(!phone)return empty;
  try { const p=JSON.parse(localStorage.getItem(KEY+phone)||'null');
    if(!p||!Array.isArray(p.addresses)||!Array.isArray(p.favorites))return empty;
    return {addresses:p.addresses.filter((a:Address)=>a&&typeof a.id==='string'&&typeof a.address==='string'&&typeof a.label==='string'&&typeof a.name==='string'&&typeof a.phone==='string'),favorites:p.favorites.filter((s:unknown)=>typeof s==='string'),defaultAddressId:typeof p.defaultAddressId==='string'?p.defaultAddressId:null};
  }catch{return empty;}
}
export function savePreferences(phone:string,p:Preferences){if(!phone)throw Error('Cần đăng nhập');localStorage.setItem(KEY+phone,JSON.stringify(p));}
