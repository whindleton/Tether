import {SandboxError,codeValid,tokenValid,digest,equal,makeVault,authorize,view,transition} from './sandbox.mjs';
const unavailable=()=>new SandboxError('Persistent sandbox is not configured.',503);
function config(oidc){
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,creatorKey=process.env.TETHER_SANDBOX_CREATOR_KEY;
 if(url!=='https://klmzcrsrkrrqhyeconzd.supabase.co')throw unavailable();
 if(process.env.TETHER_SANDBOX_BRIDGE==='oidc'){
  if(typeof oidc!=='string'||oidc.length<50||oidc.length>8192)throw unavailable();
  return {url,oidc,creatorKey};
 }
 if(!key||!creatorKey||creatorKey.length<32)throw unavailable();
 return {url,key,creatorKey};
}
export const workloadToken=request=>request.headers.get('x-vercel-oidc-token')??'';
async function bridge(cfg,payload,fetcher=fetch){
 try{
  const r=await fetcher(cfg.url+'/functions/v1/tether-sandbox-bridge',{method:'POST',headers:{Authorization:'Bearer '+cfg.oidc,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store',signal:AbortSignal.timeout(17000),redirect:'error'});
  if(!r.ok)throw Error();
  return await r.json();
 }catch{throw new SandboxError('Sandbox database unavailable.',503)}
}

async function rest(method,params,body,fetcher=fetch,resource='sandbox_vaults'){
 const {url,key}=config();
 const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
 // Legacy service_role JWT requires an Authorization header; newer sb_secret keys use apikey.
 if(key.split('.').length===3)headers.Authorization='Bearer '+key;
 let response;
 try{response=await fetcher(url+'/rest/v1/'+resource+'?'+new URLSearchParams(params),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)})}
 catch{throw new SandboxError('Sandbox database unavailable.',503)}
 if(!response.ok)throw new SandboxError('Sandbox database unavailable.',503);
 return await response.json();
}
// Status checks use only a bounded, read-only HEAD against the isolated table.
// Never expose environment values, rows, provider credentials or upstream errors.
export async function sandboxReadiness(fetcher=fetch,oidc=''){
 const result={mode:'sandbox',livePayments:false,persistentVaults:'not_configured',automaticRelease:'not_scheduled',mediation:'deterministic_demo'};
 let cfg;
 try{cfg=config(oidc)}catch{return result}
 if(cfg.oidc){
  result.creatorAccess=cfg.creatorKey?.length>=32?'configured':'not_configured';
  try{const r=await bridge(cfg,{op:'health'},fetcher);result.persistentVaults=r.ok===true?'ready':'unavailable'}catch{result.persistentVaults='unavailable'}
  return result;
 }
 const {url,key}=cfg;
 const headers={apikey:key};
 if(key.split('.').length===3)headers.Authorization='Bearer '+key;
 try{
  const response=await fetcher(url+'/rest/v1/sandbox_vaults?select=code&limit=1',{method:'HEAD',headers,cache:'no-store',signal:AbortSignal.timeout(5000)});
  result.persistentVaults=response.ok?'ready':'unavailable';
 }catch{result.persistentVaults='unavailable'}
 return result;
}
export async function create(input,oidc=''){
 const cfg=config(oidc);const {creatorKey}=cfg;
 if(!creatorKey||creatorKey.length<32)throw unavailable();
 if(!equal(input.creatorKey,creatorKey))throw new SandboxError('Tester access required.',403);
 const {row,buyer,seller}=makeVault(input);
 if(cfg.oidc)await bridge(cfg,{op:'insert',row});else await rest('POST',{},row);
 return {code:row.code,buyer,seller};
}
export async function read(code,secret,oidc=''){
 if(!codeValid(code)||!tokenValid(secret))throw new SandboxError('Vault unavailable or invalid access link.',404);
 const hash=digest(secret);
 const cfg=config(oidc);
 const [row]=cfg.oidc?await bridge(cfg,{op:'read',code,hash}):await rest('GET',{code:'eq.'+code,or:'(buyer_hash.eq.'+hash+',seller_hash.eq.'+hash+')',limit:'1'});
 const role=authorize(row,secret);
 return {row,role};
}
export async function get(code,secret,oidc=''){
 const {row,role}=await read(code,secret,oidc);
 return view(row,role);
}
export async function change(code,secret,input,oidc=''){
 const {row,role}=await read(code,secret,oidc);
 const {patch,handoff}=transition(row,secret,input);
 // Compare and swap the observed revision: concurrent release/dispute/replay cannot both succeed.
 const cfg=config(oidc);
 const rotating=input.event==='rotate_access';
 const payload=rotating?{op:'rotate',code,hash:digest(secret),revision:row.revision,role,new_hash:patch[role+'_hash']}:{op:'patch',code,hash:digest(secret),revision:row.revision,patch,...(input.event==='confirm'&&row.method==='qr'?{confirmation:input.handoff}:{})};
 const [updated]=cfg.oidc?await bridge(cfg,payload):await rest('PATCH',{code:'eq.'+code,revision:'eq.'+row.revision,[role+'_hash']:'eq.'+digest(secret),expires_at:'gt.'+new Date().toISOString()},patch);
 if(!updated)throw new SandboxError('Vault changed or expired; refresh and try again.',409);
 if(rotating&&!equal(updated[role+'_hash'],patch[role+'_hash']))throw new SandboxError('Replacement link could not be verified.',503);
 return {vault:view(updated,role),...(handoff?{handoff}:{})};
}
export async function fileDownload(code,secret,oidc=''){
 const {row}=await read(code,secret,oidc);
 if(!row.proof_file_name||typeof row.proof_file_text!=='string'||digest(row.proof_file_text)!==row.proof_file_sha256)throw new SandboxError('Evidence unavailable.',404);
 return new Response(row.proof_file_text,{headers:{'Content-Type':'text/plain; charset=utf-8','Content-Disposition':'attachment; filename="'+row.proof_file_name+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
export async function releaseDue(secret){
 const cronSecret=process.env.TETHER_SANDBOX_CRON_SECRET;
 if(!cronSecret||cronSecret.length<32||!equal(secret,cronSecret))throw new SandboxError('Scheduler authorization required.',403);
 const changed=await rest('POST',{}, {p_limit:100},fetch,'rpc/release_due_sandbox_vaults');
 if(!Number.isInteger(changed)||changed<0||changed>100)throw new SandboxError('Invalid scheduler response.',503);
 return {released:changed,simulation:true};
}
export function bearer(request){const h=request.headers.get('authorization')??'';return h.startsWith('Bearer ')?h.slice(7):'';}
export async function body(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new SandboxError('Expected JSON.',415);
 const max=205000;
 const reader=request.body?.getReader();
 if(!reader)throw new SandboxError('Expected JSON.',400);
 const chunks=[];let bytes=0;
 while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>max){await reader.cancel();throw new SandboxError('Request too large.',413)}chunks.push(value)}
 let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks))}catch{throw new SandboxError('Invalid UTF-8.',400)}
 let x;try{x=JSON.parse(t)}catch{throw new SandboxError('Invalid JSON.',400)}
 if(!x||typeof x!=='object'||Array.isArray(x))throw new SandboxError('Expected object.',400);
 return x;
}
export function error(e){return Response.json({error:e instanceof SandboxError?e.message:'Unexpected sandbox error.'},{status:e instanceof SandboxError?e.status:500,headers:{'Cache-Control':'no-store'}})}
export function result(x,status=200){return Response.json(x,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})}
