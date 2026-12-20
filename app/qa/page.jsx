'use client';
import {useState} from 'react';
import {QA_CHECKS,runHostedQa} from '../../lib/hosted-qa.mjs';
export default function QA(){
 const [key,setKey]=useState(''),[running,setRunning]=useState(false),[checks,setChecks]=useState([]),[result,setResult]=useState(null),[error,setError]=useState('');
 async function start(event){
  event.preventDefault();if(running||result)return;
  const access=key;setKey('');setRunning(true);setChecks([]);setError('');
  try{setResult(await runHostedQa(access,{onResult:item=>setChecks(old=>[...old,item])}))}
  catch{setError('Unable to start. Enter your private tester access key and try again.')}
  finally{setRunning(false)}
 }
 return <article><div className="panel"><p className="eyebrow">PRIVATE SANDBOX QUALITY CHECK</p><h2>Hosted transaction testing</h2>
 <p>Run {QA_CHECKS.length} automated checks against the actual deployed transaction API and connected sandbox database. This does not test payment providers, SMS, live mediation, or scheduled jobs.</p>
 <p className="notice">One run creates up to three fictional vaults. Their access links expire after seven days; their records remain in the database pending authorized cleanup. No funds move. The tester key is sent only to the existing creator API and is not saved.</p>
 {!result&&<form onSubmit={start}><label>Private tester access key<input type="password" autoComplete="off" required minLength={32} maxLength={200} disabled={running} value={key} onChange={e=>setKey(e.target.value)}/></label><button disabled={running||key.length<32}>{running?'Running hosted checks…':'Run hosted sandbox checks'}</button></form>}
 {error&&<p role="alert" className="notice">{error}</p>}
 <div aria-live="polite" className="qa-progress">
 {result&&<h3>{result.passed} of {result.total} checks passed</h3>}
 {QA_CHECKS.map((label,i)=><div className="qa-line" key={label}><span>{label}</span><strong className={checks[i]?.status==='pass'?'qa-pass':checks[i]?.status==='fail'?'qa-fail':''}>{checks[i]?.status==='pass'?'Passed':checks[i]?.status==='fail'?'Failed':running&&i===checks.length?'Running':'Pending'}</strong></div>)}
 </div>
 {result&&result.passed!==result.total&&<p className="notice" role="alert">Testing stopped at the first failed check. Verify the private key and connection before trying again. Any vaults already created are fictional.</p>}
 {result?.passed===result?.total&&result&&<p className="qa-pass">Hosted sandbox transaction checks passed. Real financial operations remain disabled.</p>}
 <p><a href="/status">Return to sandbox status</a></p></div></article>
}
