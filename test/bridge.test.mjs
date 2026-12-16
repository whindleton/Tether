import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ISSUER,AUDIENCE,SUBJECT,PROJECT_URL,permittedClaims,requestPlan,makeHandler} from '../supabase/functions/tether-sandbox-bridge/protocol.mjs';
import {sandboxReadiness,create,get,change} from '../lib/sandbox-store.mjs';
const claims={iss:ISSUER,aud:AUDIENCE,sub:SUBJECT,owner_id:'team_Aqxjjndrm4EIZ7ZFkRhjNr45',project_id:'prj_4IrgFOqyfNPx1b0kRGuIzQN1c9QU',environment:'production',deployment_id:'dpl_fictional'};
const code='a'.repeat(24),hash='b'.repeat(64),row={code,buyer_hash:hash,seller_hash:'c'.repeat(64),title:'Fictional',terms:'Fictional terms',amount_cents:10000,kind:'p2p',fee_split:'split',method:'qr'};
const request=(payload,token='fixture-valid')=>new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
test('bridge permits only the exact immutable Vercel project, team and hosting environment',()=>{
 assert.equal(permittedClaims(claims),true);
 for(const k of Object.keys(claims))assert.equal(permittedClaims({...claims,[k]:'other'}),false,k);
 assert.equal(permittedClaims({...claims,environment:'preview'}),false);
 assert.equal(permittedClaims({...claims,environment:'development'}),false);
});
test('bridge refuses arbitrary operations, injection, extra draft fields and identity edits',()=>{
 const n=new Date('2026-12-16T12:00:00Z');
 assert.equal(requestPlan({op:'health'}).method,'HEAD');
 assert.equal(requestPlan({op:'insert',row}).path,'/rest/v1/sandbox_vaults');
 assert.throws(()=>requestPlan({op:'insert',row:{...row,status:'released'}}));
 assert.throws(()=>requestPlan({op:'delete',code,hash}));
 assert.throws(()=>requestPlan({op:'rpc',code,hash}));
 assert.throws(()=>requestPlan({op:'read',code:code+',or=(x)',hash}));
 assert.throws(()=>requestPlan({op:'read',code,hash:'bad'}));
 const plan=requestPlan({op:'patch',code,hash,revision:0,patch:{revision:1,status:'funded'}},n);
 assert.equal(plan.params.revision,'eq.0');assert.equal(plan.params.expires_at,'gt.'+n.toISOString());assert.ok(plan.params.or.includes(hash));
 assert.throws(()=>requestPlan({op:'patch',code,hash,revision:0,patch:{revision:1,buyer_hash:hash}}));
 assert.throws(()=>requestPlan({op:'patch',code,hash,revision:1,patch:{revision:1,status:'released'}}));
});
test('bridge rejects invalid authentication before reading database secrets or invoking storage',async()=>{
 let calls=0,keyReads=0;
 const h=makeHandler({verify:async t=>{if(t==='fixture-valid')return claims;if(t==='wrong-team')return {...claims,owner_id:'other'};throw Error()},getServiceKey:()=>{keyReads++;return 'fictional-internal-key'},fetcher:async(url,o)=>{calls++;assert.equal(url,PROJECT_URL+'/rest/v1/sandbox_vaults?select=code&limit=1');assert.equal(o.method,'HEAD');return new Response(null,{status:200})}});
 for(const token of ['bad','wrong-team'])assert.equal((await h(request({op:'health'},token))).status,401);
 assert.equal((await h(request({op:'delete',code,hash}))).status,400);
 assert.equal(calls,0);assert.equal(keyReads,0);
 const valid=await h(request({op:'health'}));assert.equal(valid.status,200);assert.deepEqual(await valid.json(),{ok:true});assert.equal(calls,1);
});
test('hosted adapter preserves tester key and role authorization through the narrow bridge',async()=>{
 const k=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','TETHER_SANDBOX_BRIDGE','TETHER_SANDBOX_CREATOR_KEY'];const saved=Object.fromEntries(k.map(x=>[x,process.env[x]]));const old=globalThis.fetch;const oidc='fictional-signed-workload-token-for-mock-testing-only';
 let stored=null,calls=0;
 try{
  process.env.SUPABASE_URL=PROJECT_URL;process.env.TETHER_SANDBOX_BRIDGE='oidc';delete process.env.SUPABASE_SERVICE_ROLE_KEY;delete process.env.TETHER_SANDBOX_CREATOR_KEY;
  globalThis.fetch=async(url,opts)=>{
   calls++;assert.equal(url,PROJECT_URL+'/functions/v1/tether-sandbox-bridge');assert.equal(opts.headers.Authorization,'Bearer '+oidc);assert.equal(opts.method,'POST');assert.equal(opts.redirect,'error');
   const x=JSON.parse(opts.body);
   if(x.op==='health')return Response.json({ok:true});
   if(x.op==='insert'){stored={...x.row,status:'draft',revision:0,expires_at:new Date(Date.now()+86400000).toISOString()};return Response.json([])}
   if(x.op==='read')return Response.json(stored?.code===x.code&&[stored.buyer_hash,stored.seller_hash].includes(x.hash)?[stored]:[]);
   if(x.op==='patch'){assert.equal(x.revision,stored.revision);stored={...stored,...x.patch};return Response.json([stored])}
   throw Error('Unexpected operation');
  };
  assert.equal((await sandboxReadiness(fetch,oidc)).persistentVaults,'ready');
  assert.equal((await sandboxReadiness(fetch,oidc)).creatorAccess,'not_configured');
  const before=calls;await assert.rejects(()=>create({},oidc),e=>e.status===503);assert.equal(calls,before);
  process.env.TETHER_SANDBOX_CREATOR_KEY='fixture-creator-key-only-not-a-secret';
  await assert.rejects(()=>create({creatorKey:'wrong'},oidc),e=>e.status===403);
  const v=await create({creatorKey:process.env.TETHER_SANDBOX_CREATOR_KEY,title:'Synthetic',terms:'Fictional',amount:'100',kind:'p2p',split:'split',method:'qr'},oidc);
  assert.equal((await get(v.code,v.buyer,oidc)).role,'buyer');
  await assert.rejects(()=>change(v.code,v.seller,{event:'fund'},oidc),e=>e.status===409);
  const result=await change(v.code,v.buyer,{event:'fund'},oidc);
  assert.equal(result.vault.status,'funded');assert.equal('buyer_hash' in result.vault,false);
  await assert.rejects(()=>get(v.code,'0'.repeat(64),oidc),e=>e.status===404);
 }finally{globalThis.fetch=old;for(const x of k){if(saved[x]===undefined)delete process.env[x];else process.env[x]=saved[x]}}
});
