// Trust only the dedicated hosted sandbox. Never authorize by a mutable name alone.
export const ISSUER='https://oidc.vercel.com/tether17';
export const AUDIENCE='https://vercel.com/tether17';
export const SUBJECT='owner:tether17:project:tether-sandbox:environment:production';
export const PROJECT_URL='https://klmzcrsrkrrqhyeconzd.supabase.co';
export function permittedClaims(p){
 return p?.iss===ISSUER&&p?.aud===AUDIENCE&&p?.sub===SUBJECT&&
 p?.owner_id==='team_Aqxjjndrm4EIZ7ZFkRhjNr45'&&p?.project_id==='prj_4IrgFOqyfNPx1b0kRGuIzQN1c9QU'&&
 p?.environment==='production'&&typeof p?.deployment_id==='string'&&/^dpl_[A-Za-z0-9]+$/.test(p.deployment_id);
}
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const fields=(x,expected)=>obj(x)&&Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));
const text=(x,max)=>typeof x==='string'&&x.trim().length>0&&x.length<=max;
const list=(x,a)=>a.includes(x);
const createFields=['code','buyer_hash','seller_hash','title','terms','amount_cents','kind','fee_split','method'];
const patchFields=new Set(['revision','status','due_at','proof_summary','proof_file_name','proof_file_text','proof_file_sha256','handoff_hash','buyer_position','seller_position','buyer_acknowledged','seller_acknowledged']);
export function requestPlan(x,now=new Date()){
 if(!obj(x))throw new Error('Invalid operation');
 const path='/rest/v1/sandbox_vaults';
 const code=x.code,hash=x.hash;
 const active=now.toISOString();
 if(x.op==='health'&&fields(x,['op']))return {method:'HEAD',path,params:{select:'code',limit:'1'}};
 if(x.op==='insert'&&fields(x,['op','row'])){
  const r=x.row;
  if(!fields(r,createFields)||!hex(r.code,24)||!hex(r.buyer_hash,64)||!hex(r.seller_hash,64)||r.buyer_hash===r.seller_hash||
  !text(r.title,100)||!text(r.terms,300)||!Number.isSafeInteger(r.amount_cents)||r.amount_cents<1||r.amount_cents>100000000||
  !list(r.kind,['p2p','b2b'])||!list(r.fee_split,['buyer','seller','split'])||!list(r.method,['qr','file']))throw new Error('Invalid draft');
  return {method:'POST',path,params:{},body:r};
 }
 if(!hex(code,24)||!hex(hash,64))throw new Error('Invalid capability');
 const params={code:'eq.'+code,or:'(buyer_hash.eq.'+hash+',seller_hash.eq.'+hash+')',expires_at:'gt.'+active};
 if(x.op==='read'&&fields(x,['op','code','hash']))return {method:'GET',path,params:{...params,limit:'1'}};
 // Dedicated credential rotation, never an identity field in a generic patch.
 if(x.op==='rotate'&&fields(x,['op','code','hash','revision','role','new_hash'])){
  if(!Number.isSafeInteger(x.revision)||x.revision<0||x.revision>=2147483647||!list(x.role,['buyer','seller'])||!hex(x.new_hash,64)||x.new_hash===hash)throw new Error('Invalid rotation');
  return {method:'PATCH',path,params:{...params,revision:'eq.'+x.revision,[x.role+'_hash']:'eq.'+hash},body:{[x.role+'_hash']:x.new_hash,revision:x.revision+1}};
 }
 if(x.op==='patch'&&(fields(x,['op','code','hash','revision','patch'])||fields(x,['op','code','hash','revision','patch','confirmation']))){
  const p=x.patch;
  if(!Number.isSafeInteger(x.revision)||x.revision<0||x.revision>=2147483647||!obj(p)||p.revision!==x.revision+1||
     Object.keys(p).some(k=>!patchFields.has(k))||Object.keys(p).length<2)throw new Error('Invalid patch');
  if('status' in p&&!list(p.status,['funded','proof_submitted','disputed','released']))throw new Error('Invalid state');
  if('confirmation' in x&&(!hex(x.confirmation,64)||p.status!=='released'||p.handoff_hash!==null))throw new Error('Invalid handoff confirmation');
  return {method:'PATCH',path,params:{...params,revision:'eq.'+x.revision},body:p};
 }
 throw new Error('Invalid operation');
}
// Independently validate the participant action, including the one-use QR
// secret. The confirmation is never forwarded to the database.
// A revision compare-and-swap still protects against concurrent writes.
export async function validPatch(row,x,now=Date.now()){
 const p=x.patch;
 if(!row||row.code!==x.code||row.revision!==x.revision||!(Date.parse(row.expires_at)>now))return false;
 const role=row.buyer_hash===x.hash?'buyer':row.seller_hash===x.hash?'seller':null;
 if(!role)return false;
 const exact=(...keys)=>fields(p,['revision',...keys]);
 if(exact('status')&&p.status==='funded')return role==='buyer'&&row.status==='draft';
 if(exact('handoff_hash'))return role==='seller'&&row.method==='qr'&&row.status==='funded'&&!row.handoff_hash&&hex(p.handoff_hash,64);
 if(exact('status','handoff_hash')&&p.handoff_hash===null){
  if(p.status==='disputed')return list(row.status,['funded','proof_submitted']);
  if(p.status==='released'){
   if(role!=='buyer')return false;
   if(row.method==='file')return row.status==='proof_submitted'&&!Object.hasOwn(x,'confirmation');
   if(row.method!=='qr'||row.status!=='funded'||!hex(row.handoff_hash,64)||!hex(x.confirmation,64))return false;
   const hashed=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x.confirmation));
   const bytes=new Uint8Array(hashed);
   // Compare all bytes, without an early exit on a matching prefix.
   let diff=0;for(let i=0;i<bytes.length;i++)diff|=bytes[i]^parseInt(row.handoff_hash.slice(i*2,i*2+2),16);
   return diff===0;
  }
 }
 const proofKeys=['status','proof_summary','due_at'];
 const fileKeys=['proof_file_name','proof_file_text','proof_file_sha256'];
 if(p.status==='proof_submitted'&&(exact(...proofKeys)||exact(...proofKeys,...fileKeys))){
  if(role!=='seller'||row.status!=='funded'||row.method!=='file'||!text(p.proof_summary,500)||Math.abs(Date.parse(p.due_at)-now-48*3600000)>60000||!Number.isFinite(Date.parse(p.due_at)))return false;
  if(exact(...proofKeys))return true;
  if(typeof p.proof_file_name!=='string'||! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}[.]txt$/.test(p.proof_file_name)||!text(p.proof_file_text,32768)||p.proof_file_text.includes('\u0000')||!hex(p.proof_file_sha256,64))return false;
  const bytes=new TextEncoder().encode(p.proof_file_text);
  if(bytes.length>32768||new TextDecoder().decode(bytes)!==p.proof_file_text)return false;
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  return hash===p.proof_file_sha256;
 }
 if(row.status!=='disputed')return false;
 const position=role+'_position',ack=role+'_acknowledged';
 if(exact(position)){
  const v=p[position];return !row[position]&&fields(v,['sellerPercent','note'])&&Number.isInteger(v.sellerPercent)&&v.sellerPercent>=0&&v.sellerPercent<=100&&text(v.note,500);
 }
 return exact(ack)&&p[ack]===true&&!row[ack]&&!!row.buyer_position&&!!row.seller_position;
}
export function validRotation(row,x,now=Date.now()){
 return !!row&&row.code===x.code&&row.revision===x.revision&&Date.parse(row.expires_at)>now&&
  list(x.role,['buyer','seller'])&&row[x.role+'_hash']===x.hash&&hex(x.new_hash,64)&&x.new_hash!==row.buyer_hash&&x.new_hash!==row.seller_hash;
}
const respond=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function makeHandler({verify,getServiceKey,fetcher=fetch}){
 return async request=>{
  if(request.method!=='POST')return respond({error:'Method not allowed.'},405);
  const h=request.headers.get('authorization')??'';
  if(!h.startsWith('Bearer ')||h.length>8192)return respond({error:'Unauthorized.'},401);
  try{if(!permittedClaims(await verify(h.slice(7))))return respond({error:'Unauthorized.'},401)}catch{return respond({error:'Unauthorized.'},401)}
  let x,plan;
  try{
   if(!request.headers.get('content-type')?.startsWith('application/json')||!request.body)throw Error();
   const reader=request.body.getReader();const chunks=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>205000){await reader.cancel();return respond({error:'Request too large.'},413)}chunks.push(value)}
   const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length}
   x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));plan=requestPlan(x);
  }catch{return respond({error:'Invalid sandbox request.'},400)}
  try{
   const key=getServiceKey();if(typeof key!=='string'||!key)throw Error();
   const headers={apikey:key,'Content-Type':'application/json',Prefer:plan.method==='POST'?'return=minimal':'return=representation'};
   if(key.split('.').length===3)headers.Authorization='Bearer '+key;
   // Retry a bounded, read-only transport failure once. Never replay a
   // mutation after an ambiguous response: the revision gate and caller
   // refresh are the authority for determining whether a write committed.
   const call=async(method,params,body)=>{
    const readOnly=method==='GET'||method==='HEAD';
    const send=()=>fetcher(PROJECT_URL+plan.path+'?'+new URLSearchParams(params),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(readOnly?4000:5000),redirect:'error'});
    if(!readOnly)return send();
    try{const r=await send();if(![502,503,504].includes(r.status))return r;try{await r.body?.cancel()}catch{}}catch{}
    await new Promise(resolve=>setTimeout(resolve,200));
    return send();
   };
   if(plan.method==='PATCH'){
    const current=await call('GET',{...plan.params,limit:'1'});
    if(!current.ok)throw Error();
    const rows=await current.json();
    if(!Array.isArray(rows)||rows.length>1)throw Error();
    if(!rows.length)return respond([]);
    if(!(x.op==='rotate'?validRotation(rows[0],x):await validPatch(rows[0],x)))return respond({error:'Invalid sandbox transition.'},403);
   }
   const r=await call(plan.method,plan.params,plan.body);
   if(!r.ok)throw Error();
   if(plan.method==='HEAD')return respond({ok:true});
   if(plan.method==='POST')return respond([]);
   const data=await r.json();if(!Array.isArray(data)||data.length>1)throw Error();
   return respond(data);
  }catch{return respond({error:'Sandbox database unavailable.'},503)}
 };
}
