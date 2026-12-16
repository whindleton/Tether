import {test} from 'node:test';
import assert from 'node:assert/strict';
import {create,get,change} from '../lib/sandbox-store.mjs';
import {token} from '../lib/sandbox.mjs';
test('REST integration: fail closed, scoped reads, atomic revision conflict, no provider calls',async()=>{
 const keys=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','TETHER_SANDBOX_CREATOR_KEY'];
 const original=Object.fromEntries(keys.map(k=>[k,process.env[k]]));const originalFetch=globalThis.fetch;
 let row=null, calls=0;
 try{
  for(const k of keys)delete process.env[k];
  await assert.rejects(()=>create({}),e=>e.status===503);
  process.env.SUPABASE_URL='https://klmzcrsrkrrqhyeconzd.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY='sb_secret_fake_test_only';
  process.env.TETHER_SANDBOX_CREATOR_KEY='fictional-test-creator-key-not-a-secret';
  globalThis.fetch=async (url,opts)=>{
   calls++;
   const u=new URL(url);assert.equal(u.hostname,'klmzcrsrkrrqhyeconzd.supabase.co');assert.equal(u.pathname,'/rest/v1/sandbox_vaults');
   assert.equal(opts.headers.apikey,'sb_secret_fake_test_only');assert.equal(opts.headers.Authorization,undefined);
   if(opts.method==='POST'){row={...JSON.parse(opts.body),status:'draft',revision:0,expires_at:new Date(Date.now()+86400000).toISOString()};return Response.json([row])}
   if(opts.method==='GET'){assert.equal(u.searchParams.get('code'),'eq.'+row.code);const or=u.searchParams.get('or');assert.ok(or);return Response.json(or.includes(row.buyer_hash)||or.includes(row.seller_hash)?[{...row}]:[])}
   if(opts.method==='PATCH'){assert.equal(u.searchParams.get('code'),'eq.'+row.code);assert.ok(u.searchParams.get('expires_at'));if(u.searchParams.get('revision')!=='eq.'+row.revision)return Response.json([]);row={...row,...JSON.parse(opts.body)};return Response.json([row])}
   throw Error('Unexpected request');
  };
  await assert.rejects(()=>create({creatorKey:'wrong'}),e=>e.status===403);assert.equal(calls,0);
  const v=await create({creatorKey:process.env.TETHER_SANDBOX_CREATOR_KEY,title:'Synthetic',terms:'Synthetic terms',amount:'100',kind:'p2p',split:'split',method:'file'});
  assert.equal((await get(v.code,v.seller)).role,'seller');
  await assert.rejects(()=>get(v.code,token()),e=>e.status===404);
  await assert.rejects(()=>change(v.code,v.seller,{event:'fund'}),e=>e.status===409);
  const concurrent=await Promise.allSettled([change(v.code,v.buyer,{event:'fund'}),change(v.code,v.buyer,{event:'fund'})]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(concurrent.filter(r=>r.status==='rejected'&&r.reason.status===409).length,1);
  await change(v.code,v.seller,{event:'submit',proof:'Fictional'});
  const race=await Promise.allSettled([change(v.code,v.buyer,{event:'confirm'}),change(v.code,v.seller,{event:'dispute'})]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
 }finally{globalThis.fetch=originalFetch;for(const k of keys){if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k]}}
});
