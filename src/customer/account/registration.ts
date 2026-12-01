// UI v3: canonical registration payload matching Management CustomerForm fields.
// Only use this helper AFTER a verified phone. Local demo is not server authentication.
import type {MemberProfile} from '../data';
import {normalizePhone,tierFromPoints} from '../services/policy';
export type RegistrationInput={name:string;phone:string;email:string;address:string;consent:boolean};
export function validateRegistration(input:RegistrationInput):RegistrationInput {
 const name=input.name.trim(),phone=normalizePhone(input.phone),email=input.email.trim(),address=input.address.trim();
 if(!name||name.length>80||!phone)throw Error('Vui lòng nhập họ tên và số điện thoại hợp lệ.');
 if(email&&(email.length>150||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split('@').length!==2))throw Error('Email không hợp lệ.');
 if(address&&(address.length<10||address.length>300))throw Error('Địa chỉ cần từ 10 đến 300 ký tự.');
 if(input.consent!==true)throw Error('Cần đồng ý xử lý thông tin để đăng ký hội viên.');
 return {name,phone,email,address,consent:true};
}
// randomUUID requires a secure context; getRandomValues also works on local LAN HTTP.
export function newLocalId():string {
 return globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
}
export function createDemoMember(input:RegistrationInput, id=newLocalId(), now=new Date().toISOString()):MemberProfile {
 const value=validateRegistration(input);
 // Keep 0 initial points because the approved Customer scope excludes promotions.
 // Management's 10-point welcome bonus requires an explicit common policy decision.
 return {id:`HV-${id}`,name:value.name,phone:value.phone,email:value.email,points:0,tier:tierFromPoints(0),joinedAt:now,pointHistory:[],registrationAddress:value.address,consentAt:now};
}
