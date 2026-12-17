// One-commit opt-in, executed only in the dedicated Vercel sandbox build.
// The creator key and signed workload token stay inside the server process.
import {runHostedQa} from '../lib/hosted-qa.mjs';
import {makeBuildRouteFetcher,buildQaDecision} from '../lib/build-qa.mjs';
const decision=buildQaDecision(process.env);
if(decision==='skip'){
 console.log('Tether hosted acceptance: not requested for this commit.');
}else if(decision==='blocked'){
 console.error('Tether hosted acceptance: required sandbox build configuration unavailable.');
 process.exitCode=1;
}else{
 try{
  const result=await runHostedQa(process.env.TETHER_SANDBOX_CREATOR_KEY,{
   fetcher:makeBuildRouteFetcher(process.env.VERCEL_OIDC_TOKEN),
   onResult:item=>console.log('Tether hosted acceptance: '+item.status.toUpperCase()+' — '+item.label+(item.detail?' — '+item.detail:''))
  });
  console.log('Tether hosted acceptance: '+result.passed+'/'+result.total+' passed.');
  if(result.passed!==result.total)process.exitCode=1;
 }catch{
  console.error('Tether hosted acceptance: failed before completion.');
  process.exitCode=1;
 }
}
