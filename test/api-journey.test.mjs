import {test} from 'node:test';
import assert from 'node:assert/strict';
import {POST as create} from '../app/api/sandbox/vaults/route.js';
import {GET as get,POST as change} from '../app/api/sandbox/vaults/[shortCode]/route.js';
import {GET as download} from '../app/api/sandbox/vaults/[shortCode]/file/route.js';
import {ISSUER,AUDIENCE,SUBJECT,PROJECT_URL,makeHandler} from '../supabase/functions/tether-sandbox-bridge/protocol.mjs';
import {digest} from '../lib/sandbox.mjs';
import {QA_CHECKS,runHostedQa} from '../lib/hosted-qa.mjs';

test('synthetic API journey through real app routes and bridge, with mocked storage only',async()=>{
 const env={SUPABASE_URL:PROJECT_URL,TETHER_SANDBOX_BRIDGE:'oidc',TETHER_SANDBOX_CREATOR_KEY:'fixture-creator-not-a-real-access-key'};
 const saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));const old=globalThis.fetch;
 const oidc='fixture-signed-workload-authorization-for-test-only';
 const claims={iss:ISSUER,aud:AUDIENCE,sub:SUBJECT,owner_id:'team_Aqxjjndrm4EIZ7ZFkRhjNr45',project_id:'prj_4IrgFOqyfNPx1b0kRGuIzQN1c9QU',environment:'production',deployment_id:'dpl_fictional'};
 const db=new Map();
 let qrConfirmations=0;
 const handler=makeHandler({verify:async t=>{assert.equal(t,oidc);return claims},getServiceKey:()=> 'fictional-key',fetcher:async(url,o)=>{
  const u=new URL(url);assert.equal(u.origin,PROJECT_URL);assert.equal(u.pathname,'/rest/v1/sandbox_vaults');
  // No secrets or external provider operations may reach the fake DB.
  if(o.method==='POST'){
   const row=JSON.parse(o.body);
   assert.equal(Object.hasOwn(row,'confirmation'),false);
   assert.ok(!db.has(row.code));db.set(row.code,{...row,status:'draft',revision:0,expires_at:new Date(Date.now()+86400000).toISOString()});
   return new Response(null,{status:201});
  }
  const row=db.get(u.searchParams.get('code')?.slice(3));
  const scope=u.searchParams.get('or');
  if(!row||![row.buyer_hash,row.seller_hash].some(h=>scope?.includes('.eq.'+h)))return Response.json([]);
  const revision=u.searchParams.get('revision');
  if(revision&&revision!=='eq.'+row.revision)return Response.json([]);
  if(o.method==='GET')return Response.json([row]);
  assert.equal(o.method,'PATCH');const p=JSON.parse(o.body);
  assert.equal(Object.hasOwn(p,'confirmation'),false);
  assert.equal(Object.hasOwn(p,'handoff'),false);
  const updated={...row,...p};db.set(row.code,updated);return Response.json([updated]);
 }});
 const req=(method,secret,body)=>new Request('https://example.invalid',{method,headers:{'x-vercel-oidc-token':oidc,...(secret?{Authorization:'Bearer '+secret}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const ctx=code=>({params:Promise.resolve({shortCode:code})});
 async function action(v,secret,event,status=200){const r=await change(req('POST',secret,event),ctx(v.code));const x=await r.json();assert.equal(r.status,status,JSON.stringify(x));return x;}
 async function deal(method){const r=await create(req('POST',null,{creatorKey:env.TETHER_SANDBOX_CREATOR_KEY,title:'Fictional deal',terms:'Deliver item',amount:'100',kind:'p2p',split:'split',method}));assert.equal(r.status,201);return r.json();}
 try{
  for(const [k,v] of Object.entries(env))process.env[k]=v;
  globalThis.fetch=async(url,opts)=>{
   assert.equal(url,PROJECT_URL+'/functions/v1/tether-sandbox-bridge');
   const p=JSON.parse(opts.body);
   if(Object.hasOwn(p,'confirmation')){qrConfirmations++;assert.equal(digest(p.confirmation),db.get(p.code).handoff_hash)}
   return handler(new Request(url,opts));
  };
  const qr=await deal('qr');
  assert.equal((await get(req('GET','0'.repeat(64)),ctx(qr.code))).status,404);
  const buyerView=await (await get(req('GET',qr.buyer),ctx(qr.code))).json();
  assert.equal(buyerView.role,'buyer');assert.equal('buyer_hash' in buyerView,false);
  await action(qr,qr.seller,{event:'fund'},409);
  await action(qr,qr.buyer,{event:'fund'});
  const {handoff}=await action(qr,qr.seller,{event:'handoff'});
  await action(qr,qr.buyer,{event:'confirm',handoff:'0'.repeat(64)},403);
  // A direct, authorized workload patch must also supply the original secret.
  const row=db.get(qr.code);
  const forged={op:'patch',code:qr.code,hash:digest(qr.buyer),revision:row.revision,patch:{status:'released',handoff_hash:null,revision:row.revision+1}};
  const bridgeReq=p=>new Request(PROJECT_URL,{method:'POST',headers:{Authorization:'Bearer '+oidc,'Content-Type':'application/json'},body:JSON.stringify(p)});
  assert.equal((await handler(bridgeReq(forged))).status,403);
  assert.equal((await handler(bridgeReq({...forged,confirmation:'0'.repeat(64)}))).status,403);
  assert.equal((await action(qr,qr.buyer,{event:'confirm',handoff})).vault.status,'released');
  await action(qr,qr.buyer,{event:'confirm',handoff},403);assert.equal(qrConfirmations,1);
  const file=await deal('file');
  await action(file,file.buyer,{event:'fund'});
  const proof={event:'submit',proof:'Fictional delivery',file:{name:'fixture.txt',text:'Synthetic evidence ✓'}};
  await action(file,file.buyer,proof,409);
  const posted=await action(file,file.seller,proof);
  assert.equal(posted.vault.status,'proof_submitted');assert.equal(posted.vault.proofFile.sha256,digest(proof.file.text));
  assert.equal((await download(req('GET',qr.buyer),ctx(file.code))).status,404);
  const attachment=await download(req('GET',file.buyer),ctx(file.code));
  assert.equal(await attachment.text(),proof.file.text);assert.match(attachment.headers.get('content-disposition'),/^attachment/);
  await action(file,file.seller,{event:'dispute'});
  await action(file,file.buyer,{event:'confirm'},409);
  await action(file,file.buyer,{event:'position',sellerPercent:20,note:'Private fictional buyer note'});
  const other=await action(file,file.seller,{event:'position',sellerPercent:80,note:'Private fictional seller note'});
  assert.equal(other.vault.mediation.proposal.sellerPercent,50);assert.equal(other.vault.mediation.proposal.binding,false);
  assert.ok(!JSON.stringify(other).includes('Private fictional buyer note'));
  await action(file,file.buyer,{event:'acknowledge'});const ack=await action(file,file.seller,{event:'acknowledge'});
  assert.equal(ack.vault.mediation.bothAcknowledged,true);assert.equal(ack.vault.status,'disputed');
  // Run the same browser operator QA suite through the actual route handlers.
  const count=db.size, progress=[];
  const qa=await runHostedQa(env.TETHER_SANDBOX_CREATOR_KEY,{onResult:item=>progress.push(item),fetcher:async(path,opts)=>{
   assert.ok(path.startsWith('/api/sandbox/vaults'));
   const request=new Request('https://example.invalid'+path,{...opts,headers:{...opts.headers,'x-vercel-oidc-token':oidc}});
   if(path==='/api/sandbox/vaults')return create(request);
   const [,code,file]=path.match(/^\/api\/sandbox\/vaults\/([a-f0-9]{24})(\/file)?$/)||[];
   assert.ok(code);
   return file?download(request,ctx(code)):opts.method==='POST'?change(request,ctx(code)):get(request,ctx(code));
  }});
  assert.equal(qa.passed,QA_CHECKS.length);assert.equal(qa.total,11);assert.equal(db.size,count+3);assert.deepEqual(progress,qa.outcomes);
  assert.ok(!JSON.stringify(qa).includes(env.TETHER_SANDBOX_CREATOR_KEY));
 }finally{globalThis.fetch=old;for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v}}
});

test('hosted QA stops on first failure, does not leak response or key, and never retries creation',async()=>{
 let calls=0;const key='fictional-private-tester-key-for-qa';
 const result=await runHostedQa(key,{fetcher:async(path,opts)=>{calls++;assert.equal(path,'/api/sandbox/vaults');assert.equal(opts.method,'POST');return Response.json({error:key},{status:403})}});
 assert.equal(calls,1);assert.equal(result.passed,0);assert.equal(result.outcomes[0].status,'fail');assert.equal(result.outcomes.length,1);assert.ok(!JSON.stringify(result).includes(key));
 await assert.rejects(()=>runHostedQa('short',{fetcher:async()=>{throw Error('must not call')}}));
});
