import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectPayKeeperSandbox,evaluateQuotedCost} from '../lib/paykeeper-sandbox-preflight.mjs';

const config={environment:'sandbox',dedicatedAccountConfirmed:true,organizationId:'fixture-org',accessKey:'fixture-not-a-provider-key'};
const fixture={data:[{name:'FUNDING',currency:'USD',label:'Fictional preset',fees:{
 perDisbursement:{amount:'25.00',currency:'USD'},perDestination:{amount:'1.00',currency:'USD'},percentage:'0.25'}}]};
const response=(body=fixture,status=200)=>new Response(JSON.stringify(body),{status});
test('PayKeeper candidate uses only the documented sandbox GET and reports partial fee data',async()=>{
 let called=0;
 const result=await inspectPayKeeperSandbox({...config,url:'https://ignored.invalid'},{transport:async(url,opts)=>{
  called++;assert.equal(url,'https://app-dev.paykeeper.com/api/public/escrow/wallet-presets');
  assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.cache,'no-store');
  assert.equal(opts.headers.authorization,'Basic '+Buffer.from('fixture-org:fixture-not-a-provider-key').toString('base64'));
  assert.ok(opts.signal instanceof AbortSignal);
  return response();
 }});
 assert.equal(called,1);
 assert.deepEqual(result,{ready:true,mode:'sandbox',presets:[{name:'FUNDING',listedFees:{perDisbursementCents:2500,perDestinationCents:100,percentage:'0.25'}}],allInCostsConfirmed:false,livePayments:false});
});
test('live or unconfirmed environments and malformed credentials never call transport',async()=>{
 let called=0;
 for(const bad of [{environment:'production'},{environment:undefined},{dedicatedAccountConfirmed:false},{organizationId:'a:b'},{accessKey:''},{accessKey:'bad\nheader'}]){
  assert.equal((await inspectPayKeeperSandbox({...config,...bad},{transport:()=>{called++}})).ready,false);
 }
 assert.equal(called,0);
});
test('provider access failure, redirects and upstream errors are sanitized and never retried',async()=>{
 for(const status of [401,403,302,500]){
  let called=0;
  const result=await inspectPayKeeperSandbox(config,{transport:async()=>{called++;return response({private:'fixture-private'},status)}});
  assert.deepEqual(result,{ready:false,reason:status===401||status===403?'sandbox_access_denied':'sandbox_unavailable'});
  assert.equal(called,1);
 }
 assert.deepEqual(await inspectPayKeeperSandbox(config,{transport:()=>{throw Error('fixture-private')}}),{ready:false,reason:'sandbox_unreachable'});
 assert.deepEqual(await inspectPayKeeperSandbox(config,{transport:()=>({redirected:true,status:200})}),{ready:false,reason:'unexpected_redirect'});
});
test('malformed, oversized, duplicate and unpriced preset responses fail closed or stay unpriced',async()=>{
 for(const body of [{data:{}},{data:[...fixture.data,...fixture.data]},{data:[{...fixture.data[0],name:'bad name'}]},{data:[{...fixture.data[0],fees:{...fixture.data[0].fees,percentage:'101'}}]}]){
  assert.deepEqual(await inspectPayKeeperSandbox(config,{transport:()=>response(body)}),{ready:false,reason:'invalid_sandbox_response'});
 }
 assert.deepEqual(await inspectPayKeeperSandbox(config,{transport:()=>new Response('x'.repeat(131073))}),{ready:false,reason:'invalid_sandbox_response'});
 assert.deepEqual(await inspectPayKeeperSandbox(config,{transport:()=>response({data:[{name:'EUR_ONLY',currency:'EUR'}]})}),{ready:false,reason:'no_usd_presets'});
 const unpriced=await inspectPayKeeperSandbox(config,{transport:()=>response({data:[{name:'PAYMENT_LINK',currency:'USD'}]})});
 assert.deepEqual(unpriced,{ready:true,mode:'sandbox',presets:[{name:'PAYMENT_LINK',listedFees:null}],allInCostsConfirmed:false,livePayments:false});
});
test('fee economics use explicit all-in quotes, minimum and P2P cap without guessing provider prices',()=>{
 const base={amountCents:10000,kind:'p2p',feeSplit:'split'};
 assert.deepEqual(evaluateQuotedCost(base),{priced:false,reason:'all_in_quote_required'});
 assert.deepEqual(evaluateQuotedCost({...base,allInProviderCostCents:2500}),{priced:true,tetherFeeCents:200,allInProviderCostCents:2500,contributionCents:-2300,result:'negative'});
 assert.equal(evaluateQuotedCost({...base,allInProviderCostCents:200}).result,'break_even_before_operating_costs');
 assert.equal(evaluateQuotedCost({...base,allInProviderCostCents:150}).result,'positive_before_operating_costs');
 assert.equal(evaluateQuotedCost({...base,amountCents:1000000,allInProviderCostCents:5000}).tetherFeeCents,4900);
 assert.equal(evaluateQuotedCost({...base,amountCents:1000000,kind:'b2b',allInProviderCostCents:5000}).tetherFeeCents,15000);
});
