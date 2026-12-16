import {SandboxError,codeValid,tokenValid,digest,equal,makeVault,authorize,view,transition} from './sandbox.mjs';
const unavailable=()=>new SandboxError('Persistent sandbox is not configured.',503);
function config(){
 const url=process.env.SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,creatorKey=process.env.TETHER_SANDBOX_CREATOR_KEY;
 if(url!=='https://klmzcrsrkrrqhyeconzd.supabase.co'||!key||!creatorKey||creatorKey.length<32)throw unavailable();
 return {url,key,creatorKey};
}
async function rest(method,params,body,fetcher=fetch){
 const {url,key}=config();
 const headers={apikey:key,'Content-Type':'application/json',Prefer:'return=representation'};
 // Legacy service_role JWT requires an Authorization header; newer sb_secret keys use apikey.
 if(key.split('.').length===3)headers.Authorization='Bearer '+key;
 let response;
 try{response=await fetcher(url+'/rest/v1/sandbox_vaults?'+new URLSearchParams(params),{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)})}
 catch{throw new SandboxError('Sandbox database unavailable.',503)}
 if(!response.ok)throw new SandboxError('Sandbox database unavailable.',503);
 return await response.json();
}
export async function create(input){
 const {creatorKey}=config();
 if(!equal(input.creatorKey,creatorKey))throw new SandboxError('Tester access required.',403);
 const {row,buyer,seller}=makeVault(input);
 await rest('POST',{},row);
 return {code:row.code,buyer,seller};
}
export async function read(code,secret){
 if(!codeValid(code)||!tokenValid(secret))throw new SandboxError('Vault unavailable or invalid access link.',404);
 const hash=digest(secret);
 const [row]=await rest('GET',{code:'eq.'+code,or:'(buyer_hash.eq.'+hash+',seller_hash.eq.'+hash+')',limit:'1'});
 const role=authorize(row,secret);
 return {row,role};
}
export async function get(code,secret){
 const {row,role}=await read(code,secret);
 return view(row,role);
}
export async function change(code,secret,input){
 const {row,role}=await read(code,secret);
 const {patch,handoff}=transition(row,secret,input);
 // Compare and swap the observed revision: concurrent release/dispute/replay cannot both succeed.
 const [updated]=await rest('PATCH',{code:'eq.'+code,revision:'eq.'+row.revision,expires_at:'gt.'+new Date().toISOString()},patch);
 if(!updated)throw new SandboxError('Vault changed or expired; refresh and try again.',409);
 return {vault:view(updated,role),...(handoff?{handoff}:{})};
}
export function bearer(request){const h=request.headers.get('authorization')??'';return h.startsWith('Bearer ')?h.slice(7):'';}
export async function body(request){
 if(!request.headers.get('content-type')?.startsWith('application/json'))throw new SandboxError('Expected JSON.',415);
 const t=await request.text();
 if(t.length>4096)throw new SandboxError('Request too large.',413);
 let x;try{x=JSON.parse(t)}catch{throw new SandboxError('Invalid JSON.',400)}
 if(!x||typeof x!=='object'||Array.isArray(x))throw new SandboxError('Expected object.',400);
 return x;
}
export function error(e){return Response.json({error:e instanceof SandboxError?e.message:'Unexpected sandbox error.'},{status:e instanceof SandboxError?e.status:500,headers:{'Cache-Control':'no-store'}})}
export function result(x,status=200){return Response.json(x,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})}
