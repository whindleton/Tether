import {test} from 'node:test';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {makeVault,transition,view,validateFile,token,digest} from '../lib/sandbox.mjs';
import {body,releaseDue,fileDownload} from '../lib/sandbox-store.mjs';
const n=Date.now();
const fixture=()=>{
 const {row,buyer,seller}=makeVault({title:'Synthetic',terms:'Synthetic',amount:'200',kind:'p2p',split:'split',method:'file'});
 return {row:{...row,status:'funded',revision:0,expires_at:new Date(n+86400000).toISOString()},buyer,seller}
};
test('QR encoder/decoder carries only the 64-character one-use code',()=>{
 const code=token(),qr=QRCode.create(code,{errorCorrectionLevel:'M'}),size=qr.modules.size,scale=5,margin=4,w=(size+2*margin)*scale;
 const pixels=new Uint8ClampedArray(w*w*4).fill(255);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(qr.modules.get(y,x))for(let a=0;a<scale;a++)for(let b=0;b<scale;b++){const i=((y+margin)*scale+a)*w+(x+margin)*scale+b;pixels[i*4]=pixels[i*4+1]=pixels[i*4+2]=0}
 assert.equal(jsQR(pixels,w,w).data,code);
});
test('file validation, role guard and private view',()=>{
 const {row,seller,buyer}=fixture();
 assert.throws(()=>validateFile({name:'../proof.txt',text:'x'}));assert.throws(()=>validateFile({name:'proof.html',text:'x'}));assert.throws(()=>validateFile({name:'proof.txt',text:'x'.repeat(32769)}));assert.throws(()=>validateFile({name:'proof.txt',text:'\u0000'}));
 const input={event:'submit',proof:'Synthetic note',file:{name:'proof.txt',text:'Fictional text'}};
 assert.throws(()=>transition(row,buyer,input,n));
 const updated={...row,...transition(row,seller,input,n).patch};
 assert.equal(updated.proof_file_sha256,digest('Fictional text'));assert.equal(view(updated,'buyer').proofFile.name,'proof.txt');assert.equal('proof_file_text' in view(updated,'buyer'),false);
});
test('both positions and acknowledgments never release a dispute',()=>{
 let {row,seller,buyer}=fixture();
 assert.throws(()=>transition(row,buyer,{event:'position',sellerPercent:20,note:'Example'},n));
 row={...row,...transition(row,buyer,{event:'dispute'},n).patch};
 assert.throws(()=>transition(row,buyer,{event:'acknowledge'},n));
 assert.throws(()=>transition(row,buyer,{event:'position',sellerPercent:101,note:'Example'},n));
 row={...row,...transition(row,buyer,{event:'position',sellerPercent:20,note:'Fictional buyer view'},n).patch};
 assert.throws(()=>transition(row,buyer,{event:'position',sellerPercent:40,note:'Rewrite'},n));
 row={...row,...transition(row,seller,{event:'position',sellerPercent:80,note:'Fictional seller view'},n).patch};
 const p=view(row,'buyer').mediation.proposal;assert.equal(p.sellerPercent,50);assert.equal(p.sellerCents+p.buyerCents,row.amount_cents);assert.equal(p.binding,false);
 row={...row,...transition(row,buyer,{event:'acknowledge'},n).patch};
 row={...row,...transition(row,seller,{event:'acknowledge'},n).patch};
 assert.equal(view(row,'seller').mediation.bothAcknowledged,true);assert.equal(row.status,'disputed');assert.throws(()=>transition(row,buyer,{event:'confirm'},n));
});
test('body limit and malformed payload fail closed',async()=>{
 const request=x=>new Request('https://example.invalid',{method:'POST',headers:{'Content-Type':'application/json'},body:x});
 await assert.rejects(()=>body(request('x'.repeat(205001))),e=>e.status===413);
 await assert.rejects(()=>body(request('null')),e=>e.status===400);
 assert.deepEqual(await body(request('{"event":"fund"}')),{event:'fund'});
});
test('scheduler secret and downloadable evidence hash; no external requests',async()=>{
 const keys=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','TETHER_SANDBOX_CREATOR_KEY','TETHER_SANDBOX_CRON_SECRET'];
 const env=Object.fromEntries(keys.map(k=>[k,process.env[k]])),oldFetch=globalThis.fetch;
 const {row:base,seller,buyer}=fixture();const proof='Fictional document';
 const row={...base,proof_file_name:'proof.txt',proof_file_text:proof,proof_file_sha256:digest(proof)};
 let calls=0;
 try{
  process.env.SUPABASE_URL='https://klmzcrsrkrrqhyeconzd.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY='sb_secret_fake_test_only';
  process.env.TETHER_SANDBOX_CREATOR_KEY='fictional-creator-key-long-enough';
  process.env.TETHER_SANDBOX_CRON_SECRET='fictional-cron-key-long-enough-12345';
  globalThis.fetch=async(url,opts)=>{calls++;const u=new URL(url);assert.equal(u.hostname,'klmzcrsrkrrqhyeconzd.supabase.co');if(u.pathname.endsWith('/rpc/release_due_sandbox_vaults')){assert.equal(opts.method,'POST');assert.deepEqual(JSON.parse(opts.body),{p_limit:100});return Response.json(1)}return Response.json([row])};
  await assert.rejects(()=>releaseDue('wrong'),e=>e.status===403);assert.equal(calls,0);
  assert.deepEqual(await releaseDue(process.env.TETHER_SANDBOX_CRON_SECRET),{released:1,simulation:true});
  const r=await fileDownload(row.code,buyer);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(await r.text(),proof);
  row.proof_file_text='tampered';await assert.rejects(()=>fileDownload(row.code,seller),e=>e.status===404);
  await assert.rejects(()=>fileDownload(row.code,token()),e=>e.status===404);
 }finally{globalThis.fetch=oldFetch;for(const k of keys){if(env[k]===undefined)delete process.env[k];else process.env[k]=env[k]}}
});
