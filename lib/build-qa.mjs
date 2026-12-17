// This adapter never exposes a public route or sends tokens outside the
// existing authenticated app-to-Supabase bridge.
import {POST as create} from '../app/api/sandbox/vaults/route.js';
import {GET as get,POST as change} from '../app/api/sandbox/vaults/[shortCode]/route.js';
import {GET as download} from '../app/api/sandbox/vaults/[shortCode]/file/route.js';
const BASE='/api/sandbox/vaults';
const PROJECT_URL='https://klmzcrsrkrrqhyeconzd.supabase.co';
const hex40=s=>typeof s==='string'&&/^[a-f0-9]{40}$/.test(s);
export function buildQaDecision(env){
 const requested=env.TETHER_HOSTED_QA_COMMIT;
 if(!requested)return 'skip';
 if(!hex40(requested))return 'blocked';
 if(env.VERCEL_GIT_COMMIT_SHA!==requested)return 'skip';
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='production'||
    env.VERCEL_GIT_REPO_OWNER?.toLowerCase()!=='whindleton'||
    env.VERCEL_GIT_REPO_SLUG?.toLowerCase()!=='tether'||
    env.SUPABASE_URL!==PROJECT_URL||env.TETHER_SANDBOX_BRIDGE!=='oidc'||
    typeof env.VERCEL_OIDC_TOKEN!=='string'||env.VERCEL_OIDC_TOKEN.length<50||env.VERCEL_OIDC_TOKEN.length>8192||
    typeof env.TETHER_SANDBOX_CREATOR_KEY!=='string'||env.TETHER_SANDBOX_CREATOR_KEY.length<32||env.TETHER_SANDBOX_CREATOR_KEY.length>200)return 'blocked';
 return 'run';
}
export function makeBuildRouteFetcher(oidc,{pause=()=>new Promise(resolve=>setTimeout(resolve,350))}={}){
 if(typeof oidc!=='string'||oidc.length<50||oidc.length>8192)throw Error('Missing build workload identity.');
 return async(path,opts={})=>{
  if(typeof path!=='string')throw Error('Unsupported QA route.');
  const match=path.match(/^\/api\/sandbox\/vaults\/([a-f0-9]{24})(\/file)?$/);
  const method=opts.method??'GET';
  if(!(path===BASE&&method==='POST')&&!(match&&(method==='GET'||(!match[2]&&method==='POST'))))throw Error('Unsupported QA route.');
  await pause();
  const headers=new Headers(opts.headers);
  headers.set('x-vercel-oidc-token',oidc);
  const req=new Request('https://tether-build.invalid'+path,{method,headers,body:opts.body,signal:opts.signal});
  if(path===BASE)return create(req);
  const ctx={params:Promise.resolve({shortCode:match[1]})};
  return match[2]?download(req,ctx):method==='POST'?change(req,ctx):get(req,ctx);
 };
}
