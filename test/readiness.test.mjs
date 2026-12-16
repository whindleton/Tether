import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sandboxReadiness} from '../lib/sandbox-store.mjs';
test('sandbox readiness is fail-closed, read-only and never returns data or credentials',async()=>{
 const keys=['SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','TETHER_SANDBOX_CREATOR_KEY'];
 const original=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 let calls=0;
 try {
  for(const k of keys)delete process.env[k];
  const noCalls=()=>{calls++;throw Error('Unexpected network call')};
  const base=await sandboxReadiness(noCalls);
  assert.deepEqual(base,{mode:'sandbox',livePayments:false,persistentVaults:'not_configured',automaticRelease:'not_scheduled',mediation:'deterministic_demo'});
  process.env.SUPABASE_URL='https://wrong.example.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY='fictional-server-key';
  process.env.TETHER_SANDBOX_CREATOR_KEY='fictional-creator-key-long-enough';
  assert.equal((await sandboxReadiness(noCalls)).persistentVaults,'not_configured');assert.equal(calls,0);
  process.env.SUPABASE_URL='https://klmzcrsrkrrqhyeconzd.supabase.co';
  const ok=await sandboxReadiness(async(url,opts)=>{calls++;assert.equal(url,'https://klmzcrsrkrrqhyeconzd.supabase.co/rest/v1/sandbox_vaults?select=code&limit=1');assert.equal(opts.method,'HEAD');assert.equal(opts.cache,'no-store');assert.equal(opts.headers.apikey,'fictional-server-key');return new Response(null,{status:200})});
  assert.deepEqual(ok,{...base,persistentVaults:'ready'});assert.equal(calls,1);
  assert.equal((await sandboxReadiness(async()=>new Response(null,{status:403}))).persistentVaults,'unavailable');
  assert.deepEqual(await sandboxReadiness(async()=>{throw Error('never disclose upstream errors')}),{...base,persistentVaults:'unavailable'});
 }finally{for(const k of keys){if(original[k]===undefined)delete process.env[k];else process.env[k]=original[k]}}
});
