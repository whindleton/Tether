import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ISSUER,AUDIENCE,SUBJECT,PROJECT_URL,makeHandler,validPatch,validRotation,requestPlan} from '../supabase/functions/tether-sandbox-bridge/protocol.mjs';
import {digest,makeVault,transition} from '../lib/sandbox.mjs';
const claims={iss:ISSUER,aud:AUDIENCE,sub:SUBJECT,owner_id:'team_Aqxjjndrm4EIZ7ZFkRhjNr45',project_id:'prj_4IrgFOqyfNPx1b0kRGuIzQN1c9QU',environment:'production',deployment_id:'dpl_fictional'};
function fixture(method='qr'){
 const {row,buyer,seller}=makeVault({title:'Synthetic',terms:'Fictional',amount:'100',kind:'p2p',split:'split',method});
 return {row:{...row,status:'draft',revision:0,expires_at:new Date(Date.now()+86400000).toISOString()},buyer,seller};
}
const payload=(row,secret,patch,confirmation)=>({op:'patch',code:row.code,hash:digest(secret),revision:row.revision,patch:{revision:row.revision+1,...patch},...(confirmation===undefined?{}:{confirmation})});
async function step(row,secret,event){
 const {patch,handoff}=transition(row,secret,event);
 assert.equal(await validPatch(row,payload(row,secret,patch,event.handoff)),true,event.event);
 return {row:{...row,...patch},handoff};
}
test('bridge independently accepts valid QR transitions and refuses wrong actors or frozen release',async()=>{
 let {row,buyer,seller}=fixture();
 assert.equal(await validPatch(row,payload(row,seller,{status:'funded'})),false);
 ({row}=await step(row,buyer,{event:'fund'}));
 assert.equal(await validPatch(row,payload(row,buyer,{status:'released',handoff_hash:null})),false);
 assert.equal(await validPatch(row,payload(row,buyer,{handoff_hash:'a'.repeat(64)})),false);
 const issued=await step(row,seller,{event:'handoff'});row=issued.row;
 assert.equal(await validPatch(row,payload(row,seller,{status:'released',handoff_hash:null})),false);
 assert.equal(await validPatch(row,payload(row,buyer,{status:'released',handoff_hash:null})),false);
 assert.equal(await validPatch(row,payload(row,buyer,{status:'released',handoff_hash:null},'0'.repeat(64))),false);
 const released=await step(row,buyer,{event:'confirm',handoff:issued.handoff});
 assert.equal(released.row.status,'released');
 ({row}=await step(row,seller,{event:'dispute'}));
 assert.equal(await validPatch(row,payload(row,buyer,{status:'released',handoff_hash:null})),false);
 assert.equal(await validPatch(row,payload(row,seller,{status:'funded'})),false);
});
test('bridge validates evidence bytes, timer bounds, private positions and nonbinding acknowledgement',async()=>{
 let {row,buyer,seller}=fixture('file');
 ({row}=await step(row,buyer,{event:'fund'}));
 const submission={event:'submit',proof:'Synthetic delivery',file:{name:'delivery.txt',text:'Fictional evidence ✓'}};
 const {patch}=transition(row,seller,submission);
 for(const changed of [{proof_file_sha256:'a'.repeat(64)},{due_at:new Date().toISOString()},{proof_file_name:'bad.html'},{buyer_position:{sellerPercent:100,note:'tampered'}}]){
  assert.equal(await validPatch(row,payload(row,seller,{...patch,...changed})),false);
 }
 assert.equal(await validPatch(row,payload(row,buyer,patch)),false);
 ({row}=await step(row,seller,submission));
 assert.equal((await step(row,buyer,{event:'confirm'})).row.status,'released');
 ({row}=await step(row,buyer,{event:'dispute'}));
 assert.equal(await validPatch(row,payload(row,buyer,{seller_position:{sellerPercent:100,note:'tampered'}})),false);
 assert.equal(await validPatch(row,payload(row,buyer,{buyer_acknowledged:true})),false);
 ({row}=await step(row,buyer,{event:'position',sellerPercent:20,note:'Fictional'}));
 assert.equal(await validPatch(row,payload(row,buyer,{buyer_position:{sellerPercent:100,note:'overwrite'}})),false);
 ({row}=await step(row,seller,{event:'position',sellerPercent:80,note:'Fictional'}));
 ({row}=await step(row,buyer,{event:'acknowledge'}));
 ({row}=await step(row,seller,{event:'acknowledge'}));
 assert.equal(row.status,'disputed');
 assert.equal(await validPatch(row,payload(row,buyer,{status:'released',handoff_hash:null})),false);
 assert.equal(await validPatch({...row,expires_at:new Date(0).toISOString()},payload(row,buyer,{status:'released',handoff_hash:null})),false);
});
test('real bridge handler checks current state before PATCH and preserves CAS at the write boundary',async()=>{
 let {row,buyer,seller}=fixture();let writes=0,reads=0,forceRace=false;
 const handler=makeHandler({verify:async()=>claims,getServiceKey:()=> 'fictional-key',fetcher:async(url,opts)=>{
  const u=new URL(url);
  assert.equal(u.origin,PROJECT_URL);assert.equal(u.pathname,'/rest/v1/sandbox_vaults');
  assert.equal(u.searchParams.get('code'),'eq.'+row.code);
  assert.ok(u.searchParams.get('or').includes(row.buyer_hash)||u.searchParams.get('or').includes(row.seller_hash));
  assert.ok(u.searchParams.get('expires_at').startsWith('gt.'));
  if(opts.method==='GET'){reads++;return Response.json([row]);}
  assert.equal(opts.method,'PATCH');writes++;
  if(forceRace)return Response.json([]);
  assert.equal(u.searchParams.get('revision'),'eq.'+row.revision);
  row={...row,...JSON.parse(opts.body)};return Response.json([row]);
 }});
 const call=(secret,patch)=>handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify(payload(row,secret,patch))}));
 assert.equal((await call(seller,{status:'funded'})).status,403);assert.equal(writes,0);
 assert.equal((await call(buyer,{status:'funded'})).status,200);assert.equal(row.status,'funded');
 forceRace=true;
 const conflict=await call(buyer,{status:'disputed',handoff_hash:null});assert.deepEqual(await conflict.json(),[]);assert.equal(row.status,'funded');
 assert.equal(reads,3);assert.equal(writes,2);
});

test('bridge retries transient reads only and never replays an ambiguous write',async()=>{
 let {row,buyer}=fixture();let reads=0,writes=0;
 const handler=makeHandler({verify:async()=>claims,getServiceKey:()=> 'fictional-key',fetcher:async(url,opts)=>{
  if(opts.method==='GET'){reads++;if(reads===1)return new Response(null,{status:503});return Response.json([row]);}
  assert.equal(opts.method,'PATCH');writes++;throw new Error('Ambiguous upstream timeout');
 }});
 const p=payload(row,buyer,{status:'funded'});
 const r=await handler(new Request('https://example.invalid',{method:'POST',headers:{Authorization:'Bearer fixture','Content-Type':'application/json'},body:JSON.stringify(p)}));
 assert.equal(r.status,503);assert.equal(reads,2);assert.equal(writes,1);
});

test('rotation is a separate, revision-guarded, own-role operation; generic patch cannot edit identity',async()=>{
 const {row,buyer,seller}=fixture('file');row.status='disputed';row.revision=5;
 const newHash=digest('e'.repeat(64));
 const x={op:'rotate',code:row.code,hash:digest(buyer),revision:5,role:'buyer',new_hash:newHash};
 const plan=requestPlan(x);
 assert.deepEqual(plan.body,{buyer_hash:newHash,revision:6});
 assert.equal(plan.params.buyer_hash,'eq.'+digest(buyer));
 assert.equal(validRotation(row,x),true);
 assert.equal(validRotation(row,{...x,role:'seller'}),false);
 const sellerRotation={...x,role:'seller',hash:digest(seller)};
 assert.equal(validRotation(row,sellerRotation),true);
 assert.deepEqual(requestPlan(sellerRotation).body,{seller_hash:newHash,revision:6});
 assert.equal(validRotation(row,{...x,new_hash:digest(seller)}),false);
 assert.equal(validRotation(row,{...x,revision:4}),false);
 assert.equal(validRotation({...row,expires_at:new Date(0).toISOString()},x),false);
 assert.throws(()=>requestPlan({...x,status:'released'}));
 assert.throws(()=>requestPlan({op:'patch',code:row.code,hash:digest(buyer),revision:5,patch:{buyer_hash:newHash,revision:6}}));
 const patched=transition(row,buyer,{event:'rotate_access',replacement:'e'.repeat(64)}).patch;
 assert.deepEqual(patched,plan.body);
 assert.throws(()=>transition(row,buyer,{event:'rotate_access',replacement:seller}));
 assert.throws(()=>transition(row,buyer,{event:'rotate_access',replacement:'short'}));
 assert.throws(()=>transition(row,buyer,{event:'rotate_access',replacement:buyer}));
 assert.doesNotThrow(()=>transition({...row,...patched},'e'.repeat(64),{event:'rotate_access',replacement:'f'.repeat(64)}));
 assert.throws(()=>transition({...row,...patched},buyer,{event:'rotate_access',replacement:'f'.repeat(64)}));
 assert.equal(validRotation({...row,...patched},x),false);
});
