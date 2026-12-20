// Operator-only, read-only preflight for a candidate provider. Not imported
// by application routes. Never initiates a transaction, deposit or payout.
import {fees} from './demo.mjs';

const PRESETS_URL='https://app-dev.paykeeper.com/api/public/escrow/wallet-presets';
const MAX_BYTES=131072;
const fail=reason=>Object.freeze({ready:false,reason});
const ascii=(v,min,max)=>typeof v==='string'&&v.length>=min&&v.length<=max&&/^[\x21-\x7e]+$/.test(v);
const usdCents=v=>{
 if(v?.currency!=='USD'||typeof v.amount!=='string'||!/^\d{1,8}(\.\d{1,2})?$/.test(v.amount))throw Error('Invalid USD amount');
 const [d,c='']=v.amount.split('.');
 return Number(d)*100+Number(c.padEnd(2,'0'));
};
const percent=v=>{
 if(typeof v!=='string'||!/^\d{1,3}(\.\d{1,6})?$/.test(v)||Number(v)>100)throw Error('Invalid percentage');
 return v;
};
async function boundedJson(response){
 if(!response.body)throw Error('Missing body');
 const reader=response.body.getReader();let count=0;const parts=[];
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   count+=value.byteLength;
   if(count>MAX_BYTES){await reader.cancel();throw Error('Response exceeds limit')}
   parts.push(Buffer.from(value));
  }
 }finally{reader.releaseLock()}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
export async function inspectPayKeeperSandbox(config,{transport=fetch}={}){
 // This explicit operator attestation is not proof of credentials' mode.
 // The fixed sandbox hostname and no redirects enforce the network boundary.
 if(config?.environment!=='sandbox'||config?.dedicatedAccountConfirmed!==true)
  return fail('sandbox_confirmation_required');
 const {organizationId,accessKey}=config;
 if(!ascii(organizationId,1,128)||organizationId.includes(':')||!ascii(accessKey,8,512))
  return fail('sandbox_credentials_required');
 let response;
 try{
  response=await transport(PRESETS_URL,{
   method:'GET',cache:'no-store',redirect:'error',
   headers:{accept:'application/json',authorization:'Basic '+Buffer.from(organizationId+':'+accessKey,'utf8').toString('base64')},
   signal:AbortSignal.timeout(5000)
  });
 }catch{return fail('sandbox_unreachable')}
 if(response.redirected)return fail('unexpected_redirect');
 if(response.status===401||response.status===403)return fail('sandbox_access_denied');
 if(response.status!==200)return fail('sandbox_unavailable');
 try{
  const body=await boundedJson(response);
  if(!Array.isArray(body?.data)||body.data.length>100)throw Error('Invalid presets');
  const presets=[];
  for(const preset of body.data){
   if(preset?.currency!=='USD')continue;
   if(!ascii(preset.name,1,64)||!/^[A-Za-z0-9_-]+$/.test(preset.name))throw Error('Invalid preset');
   // Other charges and contractual conditions are not established by this read.
   const feeSchedule=preset.fees;
   let listedFees=null;
   if(feeSchedule?.perDisbursement&&feeSchedule?.perDestination&&feeSchedule?.percentage!==undefined){
    listedFees={perDisbursementCents:usdCents(feeSchedule.perDisbursement),perDestinationCents:usdCents(feeSchedule.perDestination),percentage:percent(feeSchedule.percentage)};
   }
   if(presets.some(p=>p.name===preset.name))throw Error('Duplicate preset');
   presets.push({name:preset.name,listedFees});
  }
  if(!presets.length)return fail('no_usd_presets');
  return {ready:true,mode:'sandbox',presets,allInCostsConfirmed:false,livePayments:false};
 }catch{return fail('invalid_sandbox_response')}
}

// Evaluate *quoted all-in provider cost*, not a single fee-schedule field.
// Gross contribution excludes Tether's own operating, fraud and support costs.
export function evaluateQuotedCost({amountCents,kind,feeSplit,allInProviderCostCents}={}){
 if(!Number.isSafeInteger(allInProviderCostCents)||allInProviderCostCents<0)
  return {priced:false,reason:'all_in_quote_required'};
 let quote;
 try{quote=fees(amountCents,kind,feeSplit)}
 catch{return {priced:false,reason:'invalid_deal'}}
 if(quote.sellerNet<=0)return {priced:false,reason:'invalid_deal'};
 const contributionCents=quote.fee-allInProviderCostCents;
 return {priced:true,tetherFeeCents:quote.fee,allInProviderCostCents,contributionCents,
  result:contributionCents>0?'positive_before_operating_costs':contributionCents===0?'break_even_before_operating_costs':'negative'};
}
