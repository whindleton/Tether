'use client';
import {useEffect,useState} from 'react';
import {useParams} from 'next/navigation';
const usd=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
export default function Vault(){
 const {shortCode}=useParams();const [secret,setSecret]=useState(''),[vault,setVault]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[proof,setProof]=useState(''),[handoff,setHandoff]=useState(''),[issued,setIssued]=useState('');
 const path='/api/sandbox/vaults/'+shortCode;
 useEffect(()=>{const key=location.hash.slice(1);if(/^[a-f0-9]{64}$/.test(key)){setSecret(key);history.replaceState(null,'',location.pathname)}else setError('Open your private buyer or seller link to access this test vault.');},[shortCode]);
 async function request(event,active=secret){
  if(!active)return;setBusy(true);setError('');
  try{const r=await fetch(path,{method:event?'POST':'GET',headers:{Authorization:'Bearer '+active,'Content-Type':'application/json'},...(event?{body:JSON.stringify({event,proof,handoff})}:{})});const j=await r.json();if(!r.ok)throw Error(j.error);setVault(j.vault??j);if(j.handoff)setIssued(j.handoff);if(event==='dispute'||event==='confirm')setIssued('')}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 useEffect(()=>{if(secret)request(null,secret)},[secret]);
 return <article><div className="panel"><p className="eyebrow">PRIVATE TEST VAULT · NO REAL MONEY</p>{vault?<><h2>{vault.title}</h2><p>{vault.terms}</p><p>Signed-in test role: <strong>{vault.role}</strong></p><p>Status: <strong>{vault.status.replaceAll('_',' ')}</strong></p><div className="quote"><p>Simulated buyer total <strong>{usd(vault.quote.buyerTotal)}</strong></p><p>Simulated seller proceeds <strong>{usd(vault.quote.sellerNet)}</strong></p></div>{vault.proof_summary&&<p>Delivery note: {vault.proof_summary}</p>}{vault.due_at&&<p>Review deadline: {new Date(vault.due_at).toLocaleString()} (automatic release not enabled)</p>}
 <div className="actions">{vault.role==='buyer'&&vault.status==='draft'&&<button disabled={busy} onClick={()=>request('fund')}>Simulate buyer funding</button>}
 {vault.role==='seller'&&vault.status==='funded'&&vault.method==='file'&&<><label>Fictional delivery proof<textarea value={proof} onChange={e=>setProof(e.target.value)} maxLength={500}/></label><button disabled={busy||!proof.trim()} onClick={()=>request('submit')}>Submit delivery note</button></>}
 {vault.role==='seller'&&vault.status==='funded'&&vault.method==='qr'&&<><button disabled={busy||!!issued} onClick={()=>request('handoff')}>Generate single-use handoff code</button>{issued&&<label>Give this code to the buyer at handoff<input readOnly value={issued}/></label>}</>}
 {vault.role==='buyer'&&vault.status==='funded'&&vault.method==='qr'&&<><label>Seller handoff code<input value={handoff} onChange={e=>setHandoff(e.target.value)} maxLength={64}/></label><button disabled={busy||handoff.length!==64} onClick={()=>request('confirm')}>Confirm handoff (simulation)</button></>}
 {vault.role==='buyer'&&vault.status==='proof_submitted'&&<button disabled={busy} onClick={()=>request('confirm')}>Approve delivery (simulation)</button>}
 {['funded','proof_submitted'].includes(vault.status)&&<button className="secondary" disabled={busy} onClick={()=>request('dispute')}>Dispute and freeze</button>}
 {vault.status==='disputed'&&<p className="notice">Disputed. All simulated releases are blocked. Mediation is not connected.</p>}
 {vault.status==='released'&&<p className="notice">Simulated release completed. No funds moved.</p>}
 <button disabled={busy} className="secondary" onClick={()=>request(null)}>Refresh vault</button></div></>:<h2>{busy?'Loading vault…':'Test vault'}</h2>}{error&&<p role="alert" className="notice">{error}</p>}<p><a href="/">Return home</a></p></div></article>
}
