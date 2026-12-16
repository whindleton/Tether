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
 if(x.op==='patch'&&fields(x,['op','code','hash','revision','patch'])){
  const p=x.patch;
  if(!Number.isSafeInteger(x.revision)||x.revision<0||x.revision>=2147483647||!obj(p)||p.revision!==x.revision+1||
     Object.keys(p).some(k=>!patchFields.has(k))||Object.keys(p).length<2)throw new Error('Invalid patch');
  if('status' in p&&!list(p.status,['funded','proof_submitted','disputed','released']))throw new Error('Invalid state');
  return {method:'PATCH',path,params:{...params,revision:'eq.'+x.revision},body:p};
 }
 throw new Error('Invalid operation');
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
   const r=await fetcher(PROJECT_URL+plan.path+'?'+new URLSearchParams(plan.params),{method:plan.method,headers,body:plan.body===undefined?undefined:JSON.stringify(plan.body),cache:'no-store',signal:AbortSignal.timeout(7000),redirect:'error'});
   if(!r.ok)throw Error();
   if(plan.method==='HEAD')return respond({ok:true});
   if(plan.method==='POST')return respond([]);
   const data=await r.json();if(!Array.isArray(data)||data.length>1)throw Error();
   return respond(data);
  }catch{return respond({error:'Sandbox database unavailable.'},503)}
 };
}
