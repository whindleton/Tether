import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {observeTestPayment} from '../lib/stripe-event-policy.mjs';

// Intentionally not the Stripe signature format or an actual account/secret.
// This isolated fixture tests the verification boundary, not the Stripe SDK.
const fixtureKey='public-fake-test-fixture';
const sign=raw=>createHmac('sha256',fixtureKey).update(raw).digest('hex');
const verify=(raw,signature)=>{
 const expected=Buffer.from(sign(raw));
 const given=Buffer.from(signature);
 if(given.length!==expected.length||!timingSafeEqual(given,expected)){
  throw new Error('fixture verification failed');
 }
 return JSON.parse(raw.toString('utf8'));
};
const binding={accountId:'acct_fixtureSandbox',intentId:'pi_fixture123',vaultCode:'0123456789abcdef01234567',currency:'usd',amountCents:10000,kind:'p2p',feeSplit:'split'};
const context={accountId:binding.accountId,livemode:false};
function fixture(type='payment_intent.amount_capturable_updated',overrides={}){
 const state=type==='payment_intent.succeeded'?{status:'succeeded',amount_capturable:0,amount_received:10100}:
 type==='payment_intent.payment_failed'?{status:'requires_payment_method',amount_capturable:0,amount_received:0}:
 {status:'requires_capture',amount_capturable:10100,amount_received:0};
 return {id:'evt_fixture123',object:'event',livemode:false,type,data:{object:{id:binding.intentId,object:'payment_intent',livemode:false,currency:'usd',amount:10100,metadata:{tether_vault_code:binding.vaultCode,tether_mode:'sandbox'},...state,...overrides}}};
}
function request(event=fixture(),extra={}){
 const raw=Buffer.from(JSON.stringify(event));
 return {context,binding,raw,signature:sign(raw),verify,...extra};
}
test('offline payment policy observes authorization, capture and failure as distinct test states',async()=>{
 for(const [type,observation] of [['payment_intent.amount_capturable_updated','test_authorized'],['payment_intent.succeeded','test_succeeded'],['payment_intent.payment_failed','test_failed']]){
  assert.deepEqual(await observeTestPayment(request(fixture(type))),{accepted:true,observation,eventId:'evt_fixture123',intentId:binding.intentId});
 }
});
test('live, unknown and incorrectly bound account contexts fail before verification',async()=>{
 for(const bad of [undefined,{...context,livemode:true},{...context,livemode:'false'},{...context,accountId:'acct_other'}]){
  let called=false;
  assert.deepEqual(await observeTestPayment(request(fixture(),{context:bad,verify:()=>{called=true}})),{accepted:false,reason:'sandbox_required'});
  assert.equal(called,false);
 }
});
test('unsigned, malformed, oversized and tampered fixture bodies are rejected',async()=>{
 const original=request();
 for(const bad of [{signature:''},{signature:'bad'},{verify:undefined},{raw:'not bytes'},{raw:Buffer.alloc(262145)},{raw:Buffer.concat([original.raw,Buffer.from(' ')])}]){
  assert.equal((await observeTestPayment({...original,...bad})).accepted,false);
 }
 const malformed=Buffer.from('{');
 assert.equal((await observeTestPayment({...original,raw:malformed,signature:sign(malformed)})).reason,'signature_invalid');
});
test('even correctly verified fixture events cannot represent live or connected accounts',async()=>{
 for(const extra of [{livemode:true},{livemode:undefined},{account:'acct_other'},{context:'acct_other'},{object:'not_event'},{id:'invalid'}]){
  assert.equal((await observeTestPayment(request({...fixture(),...extra}))).reason,'event_not_sandbox_platform');
 }
 assert.equal((await observeTestPayment(request(fixture(undefined,{livemode:true})))).reason,'payment_binding_mismatch');
});
test('intent, currency, buyer fee, metadata and payment object are bound exactly',async()=>{
 for(const extra of [{id:'pi_other'},{currency:'eur'},{amount:10000},{amount:10101},{amount:'10100'},{metadata:{}},{metadata:{tether_vault_code:binding.vaultCode,tether_mode:'live'}},{object:'charge'}]){
  assert.equal((await observeTestPayment(request(fixture(undefined,extra)))).reason,'payment_binding_mismatch');
 }
 for(const extra of [{amountCents:-1},{vaultCode:'invalid'},{intentId:'invalid'},{currency:'eur'},{feeSplit:'invalid'}]){
  assert.equal((await observeTestPayment(request(fixture(),{binding:{...binding,...extra}}))).reason,'binding_invalid');
 }
});
test('unsupported events and partial or inconsistent authorization/capture fail closed',async()=>{
 assert.equal((await observeTestPayment(request(fixture('charge.succeeded')))).reason,'unsupported_event');
 for(const [type,extra] of [
  ['payment_intent.amount_capturable_updated',{status:'processing'}],
  ['payment_intent.amount_capturable_updated',{amount_capturable:10000}],
  ['payment_intent.amount_capturable_updated',{amount_received:1}],
  ['payment_intent.succeeded',{amount_received:10000}],
  ['payment_intent.succeeded',{amount_capturable:1}],
  ['payment_intent.payment_failed',{amount_received:1}]
 ])assert.equal((await observeTestPayment(request(fixture(type,extra)))).reason,'payment_state_mismatch');
});
test('duplicate observations are stateless and expose neither body nor verification errors',async()=>{
 const input=request();
 const first=await observeTestPayment(input);
 assert.deepEqual(await observeTestPayment(input),first);
 assert.ok(Object.isFrozen(first));
 assert.deepEqual(await observeTestPayment({...input,verify:()=>{throw new Error('private fixture error')}}),{accepted:false,reason:'signature_invalid'});
});
