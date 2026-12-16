import {createHash, randomBytes, timingSafeEqual} from 'node:crypto';
import {fees,advance} from './demo.mjs';

export class SandboxError extends Error {
 constructor(message,status=400){super(message);this.status=status}
}
export const token=()=>randomBytes(32).toString('hex');
export const digest=s=>createHash('sha256').update(s).digest('hex');
export const codeValid=s=>typeof s==='string'&&/^[a-f0-9]{24}$/.test(s);
export const tokenValid=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.length===b.length&&timingSafeEqual(Buffer.from(digest(a),'hex'),Buffer.from(digest(b),'hex'));
const fail=(message,status)=>{throw new SandboxError(message,status)};
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max?v.trim():fail('Invalid required field.');
export function makeVault(input) {
 const {amount,kind,split,method}=input;
 if(typeof amount!=='string'||!/^\d{1,7}(\.\d{1,2})?$/.test(amount)||!['file','qr'].includes(method))fail('Invalid amount or verification method.');
 const cents=Math.round(Number(amount)*100);
 let quote;try{quote=fees(cents,kind,split)}catch{fail('Invalid price or fee selection.')}
 if(quote.sellerNet<=0)fail('Seller proceeds must be positive.');
 const buyer=token(),seller=token();
 const row={code:randomBytes(12).toString('hex'),buyer_hash:digest(buyer),seller_hash:digest(seller),title:clean(input.title,100),terms:clean(input.terms,300),amount_cents:cents,kind,fee_split:split,method};
 return {row,buyer,seller};
}
export function authorize(row,secret,now=Date.now()){
 if(!row||!tokenValid(secret)||!(Date.parse(row.expires_at)>now))fail('Vault unavailable or invalid access link.',404);
 const hash=digest(secret);
 if(equal(hash,row.buyer_hash))return 'buyer';
 if(equal(hash,row.seller_hash))return 'seller';
 fail('Vault unavailable or invalid access link.',404);
}
export function view(row,role){
 const {code,title,terms,method,status,revision,due_at,proof_summary,expires_at}=row;
 return {code,title,terms,method,status,revision,due_at,proof_summary,expires_at,role,quote:fees(row.amount_cents,row.kind,row.fee_split)};
}
export function transition(row,secret,input,now=Date.now()){
 const role=authorize(row,secret,now);
 const {event}=input;
 let handoff;
 if(event==='handoff'){
  if(role!=='seller'||row.status!=='funded'||row.method!=='qr'||row.handoff_hash)fail('Handoff is not available.',409);
  handoff=token();
  return {patch:{handoff_hash:digest(handoff),revision:row.revision+1},handoff};
 }
 if(event==='timer')fail('Timer is reserved for server jobs.',403);
 if(event==='confirm'&&row.method==='qr'){
  if(role!=='buyer'||!tokenValid(input.handoff)||!equal(digest(input.handoff),row.handoff_hash))fail('Valid one-use handoff code required.',403);
 }
 let next;try{next=advance({status:row.status,method:row.method,dueAt:Date.parse(row.due_at)},event,role,now)}catch{fail('Action not allowed for this participant or state.',409)}
 const patch={status:next.status,revision:row.revision+1};
 if(event==='submit'){patch.proof_summary=clean(input.proof,500);patch.due_at=new Date(next.dueAt).toISOString();}
 if(event==='confirm'||event==='dispute')patch.handoff_hash=null;
 return {patch};
}
