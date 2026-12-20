// Offline policy experiment only. Not imported by a route or connected to Stripe.
// A future adapter MUST supply the official SDK's constructEvent on raw bytes,
// bound to the independently verified sandbox account and its signing secret.
import {fees} from './demo.mjs';

const identifier=(value,prefix)=>typeof value==='string'&&value.length<=128&&new RegExp('^'+prefix+'[A-Za-z0-9_]+$').test(value);
const reject=reason=>Object.freeze({accepted:false,reason});

// context and binding must be server-owned, not webhook fields or caller data.
// A successful observation is NOT authority to release, update or transfer funds.
export async function observeTestPayment({raw,signature,verify,context,binding}={}){
 if(context?.livemode!==false||!identifier(context.accountId,'acct_')||
    context.accountId!==binding?.accountId)return reject('sandbox_required');
 if(!identifier(binding.intentId,'pi_')||typeof binding.vaultCode!=='string'||
    !/^[a-f0-9]{24}$/.test(binding.vaultCode)||binding.currency!=='usd')return reject('binding_invalid');
 let expected;
 try { expected=fees(binding.amountCents,binding.kind,binding.feeSplit).buyerTotal; }
 catch { return reject('binding_invalid'); }
 if(!Buffer.isBuffer(raw)||raw.length===0||raw.length>262144||
    typeof signature!=='string'||!signature.trim()||signature.length>4096||
    typeof verify!=='function')return reject('verification_required');
 let event;
 try {event=await verify(raw,signature)}catch{return reject('signature_invalid')}
 if(event?.object!=='event'||event.livemode!==false||
    event.account!=null||event.context!=null||!identifier(event.id,'evt_'))return reject('event_not_sandbox_platform');
 if(!['payment_intent.amount_capturable_updated','payment_intent.succeeded','payment_intent.payment_failed'].includes(event.type))return reject('unsupported_event');
 const payment=event.data?.object;
 if(payment?.object!=='payment_intent'||payment.livemode!==false||
    payment.id!==binding.intentId||payment.currency!==binding.currency||
    payment.amount!==expected||payment.metadata?.tether_vault_code!==binding.vaultCode||
    payment.metadata?.tether_mode!=='sandbox')return reject('payment_binding_mismatch');
 let observation;
 if(event.type==='payment_intent.amount_capturable_updated'&&payment.status==='requires_capture'&&
    payment.amount_capturable===expected&&payment.amount_received===0)observation='test_authorized';
 else if(event.type==='payment_intent.succeeded'&&payment.status==='succeeded'&&
    payment.amount_capturable===0&&payment.amount_received===expected)observation='test_succeeded';
 else if(event.type==='payment_intent.payment_failed'&&payment.status==='requires_payment_method'&&
    payment.amount_capturable===0&&payment.amount_received===0)observation='test_failed';
 else return reject('payment_state_mismatch');
 return Object.freeze({accepted:true,observation,eventId:event.id,intentId:payment.id});
}
