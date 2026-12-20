'use client';
import {useEffect,useState} from 'react';
import {useParams} from 'next/navigation';
import {HandoffQR,HandoffScanner} from '../../../components/HandoffQR.jsx';
const usd=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
export default function Vault(){
 const {shortCode}=useParams();const [secret,setSecret]=useState(''),[vault,setVault]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[proof,setProof]=useState(''),[handoff,setHandoff]=useState(''),[issued,setIssued]=useState(''),[file,setFile]=useState(null),[note,setNote]=useState(''),[sellerPercent,setSellerPercent]=useState('50');
 const [replacement,setReplacement]=useState(''),[rotationStage,setRotationStage]=useState(''),[newLink,setNewLink]=useState('');
 const path='/api/sandbox/vaults/'+shortCode;
 const linkFor=key=>typeof location==='undefined'?'':location.origin+'/v/'+shortCode+'#'+key;
 function prepareReplacement(){
  try{
   const key=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   setReplacement(key);setRotationStage('prepared');setNewLink('');setError('');
  }catch{setError('Secure link generation is unavailable on this device.');}
 }
 function acceptReplacement(key,updated){
  setSecret(key);setVault(updated);setNewLink(linkFor(key));setReplacement('');setRotationStage('');setError('');
 }
 async function verifyReplacement(){
  const r=await fetch(path,{headers:{Authorization:'Bearer '+replacement},cache:'no-store'});
  if(!r.ok)return false;
  const updated=await r.json();
  if(updated.role!==vault.role||updated.code!==vault.code)return false;
  acceptReplacement(replacement,updated);return true;
 }
 async function rotateAccess(){
  if(!replacement||busy)return;
  setBusy(true);setError('');
  try{
   // The candidate is already visible before the write. Never replay it.
   try{
    const r=await fetch(path,{method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({event:'rotate_access',replacement}),cache:'no-store'});
    if(r.ok&&await verifyReplacement())return;
   }catch{}
   try{if(await verifyReplacement())return}catch{}
   setRotationStage('uncertain');
   setError('Replacement not confirmed. Keep both links. Check the replacement without repeating the change; reopen your original link if it is still active.');
  }finally{setBusy(false)}
 }
 async function checkReplacement(){
  setBusy(true);setError('');
  try{if(!await verifyReplacement())setError('New link is not confirmed. Keep your original and candidate links.');}
  catch{setError('Unable to check the new link. Try the check again later.');}
  finally{setBusy(false)}
 }

 useEffect(()=>{const key=location.hash.slice(1);if(/^[a-f0-9]{64}$/.test(key)){setSecret(key);history.replaceState(null,'',location.pathname)}else setError('Open your private buyer or seller link to access this test vault.');},[shortCode]);
 async function request(event,active=secret,extra={}){
  if(!active)return;setBusy(true);setError('');
  try{const r=await fetch(path,{method:event?'POST':'GET',headers:{Authorization:'Bearer '+active,'Content-Type':'application/json'},...(event?{body:JSON.stringify({event,...extra})}:{})});const j=await r.json();if(!r.ok)throw Error(j.error);setVault(j.vault??j);if(j.handoff)setIssued(j.handoff);if(event==='dispute'||event==='confirm')setIssued('');if(event==='submit')setFile(null)}catch(e){setError(e.message)}finally{setBusy(false)}
 }
 useEffect(()=>{if(secret)request(null,secret)},[secret]);
 async function choose(e){
  setError('');setFile(null);const selected=e.target.files?.[0];if(!selected)return;
  try{if(selected.size>32768||! /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}[.]txt$/.test(selected.name))throw Error('Choose a .txt file up to 32 KiB with a simple file name.');
   const text=new TextDecoder('utf-8',{fatal:true}).decode(await selected.arrayBuffer());if(!text.trim()||text.includes('\u0000'))throw Error('Use a valid nonempty fictional text file.');setFile({name:selected.name,text})
  }catch(e){setError(e.message);e.target.value=''}
 }
 async function download(){setBusy(true);setError('');try{const r=await fetch(path+'/file',{headers:{Authorization:'Bearer '+secret}});if(!r.ok)throw Error('Evidence unavailable.');const url=URL.createObjectURL(await r.blob());const a=document.createElement('a');a.href=url;a.download=vault.proofFile.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){setError(e.message)}finally{setBusy(false)}}
 return <article><div className="panel"><p className="eyebrow">PRIVATE TEST VAULT · NO REAL MONEY</p>{vault?<><h2>{vault.title}</h2><p>{vault.terms}</p><p>Signed-in test role: <strong>{vault.role}</strong></p><p>Status: <strong>{vault.status.replaceAll('_',' ')}</strong></p><div className="quote"><p>Simulated buyer total <strong>{usd(vault.quote.buyerTotal)}</strong></p><p>Simulated seller proceeds <strong>{usd(vault.quote.sellerNet)}</strong></p></div>{vault.proof_summary&&<p>Delivery note: {vault.proof_summary}</p>}{vault.proofFile&&<div className="actions"><p>Fictional evidence: {vault.proofFile.name}</p><button className="secondary" disabled={busy} onClick={download}>Download evidence</button></div>}{vault.due_at&&<p>Review deadline: {new Date(vault.due_at).toLocaleString()} (scheduler not activated)</p>}
 <div className="actions">{vault.role==='buyer'&&vault.status==='draft'&&<button disabled={busy} onClick={()=>request('fund')}>Simulate buyer funding</button>}
 {vault.role==='seller'&&vault.status==='funded'&&vault.method==='file'&&<><label>Fictional delivery proof<textarea value={proof} onChange={e=>setProof(e.target.value)} maxLength={500}/></label><label>Optional fictional text evidence (.txt, 32 KiB maximum)<input type="file" accept=".txt,text/plain" onChange={choose}/></label>{file&&<p>{file.name} ready to submit</p>}<button disabled={busy||!proof.trim()} onClick={()=>request('submit',secret,{proof,file})}>Submit delivery proof</button></>}
 {vault.role==='seller'&&vault.status==='funded'&&vault.method==='qr'&&<><button disabled={busy||!!issued} onClick={()=>request('handoff')}>Generate single-use handoff code</button>{issued&&<><HandoffQR code={issued}/><label>Give this code to the buyer at handoff<input readOnly value={issued}/></label></>}</>}
 {vault.role==='buyer'&&vault.status==='funded'&&vault.method==='qr'&&<><HandoffScanner onScan={setHandoff}/><label>Seller handoff code<input value={handoff} onChange={e=>setHandoff(e.target.value)} maxLength={64}/></label><button disabled={busy||handoff.length!==64} onClick={()=>request('confirm',secret,{handoff})}>Confirm handoff (simulation)</button></>}
 {vault.role==='buyer'&&vault.status==='proof_submitted'&&<button disabled={busy} onClick={()=>request('confirm')}>Approve delivery (simulation)</button>}
 {['funded','proof_submitted'].includes(vault.status)&&<button className="secondary" disabled={busy} onClick={()=>request('dispute')}>Dispute and freeze</button>}
 {vault.status==='disputed'&&<><p className="notice">Disputed. All releases are blocked. The following negotiation exercise is nonbinding and does not use AI or move funds.</p>{!vault.mediation?.ownPosition?<><label>Requested seller share of original deal (%)<input type="number" min="0" max="100" step="1" value={sellerPercent} onChange={e=>setSellerPercent(e.target.value)}/></label><label>Fictional explanation<textarea maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label><button disabled={busy||!note.trim()||sellerPercent===''||!Number.isInteger(Number(sellerPercent))||Number(sellerPercent)<0||Number(sellerPercent)>100} onClick={()=>request('position',secret,{note,sellerPercent:Number(sellerPercent)})}>Submit position</button></>:<p>Your position: {vault.mediation.ownPosition.sellerPercent}% to seller. {vault.mediation.otherSubmitted?'Both positions submitted.':'Waiting for other participant.'}</p>}{vault.mediation?.proposal&&<><div className="quote"><p>Proposed principal to seller <strong>{usd(vault.mediation.proposal.sellerCents)}</strong></p><p>Proposed principal to buyer <strong>{usd(vault.mediation.proposal.buyerCents)}</strong></p></div><p>{vault.mediation.proposal.note} Fees are excluded from this exercise.</p><button disabled={busy||vault.mediation.ownAcknowledged} onClick={()=>request('acknowledge')}>{vault.mediation.ownAcknowledged?'Proposal acknowledged':'Acknowledge nonbinding proposal'}</button>{vault.mediation.bothAcknowledged&&<p>Both participants acknowledged the proposal. Vault remains disputed; nothing is released.</p>}</>}</>}
 {vault.status==='released'&&<p className="notice">Simulated release completed. No funds moved.</p>}
 <button disabled={busy} className="secondary" onClick={()=>request(null)}>Refresh vault</button>
 <details><summary>Private link security</summary><p>Replace only your own access link. Your old link stops working once the change succeeds. The other participant and deal status are unaffected. Save the replacement before confirming; this is not account recovery.</p>
 {newLink&&<label>Active replacement link<input readOnly value={newLink}/></label>}
 {!replacement&&<button disabled={busy} className="secondary" onClick={prepareReplacement}>Prepare replacement link</button>}
 {replacement&&<><label>Save this private candidate link before confirming<input readOnly value={linkFor(replacement)}/></label>
 {rotationStage==='prepared'?<><button disabled={busy} onClick={rotateAccess}>Replace my access link</button><button disabled={busy} className="secondary" onClick={()=>{setReplacement('');setRotationStage('')}}>Cancel</button></>:<button disabled={busy} className="secondary" onClick={checkReplacement}>Check replacement link</button>}</>}
 </details></div></>:<h2>{busy?'Loading vault…':'Test vault'}</h2>}{error&&<p role="alert" className="notice">{error}</p>}<p><a href="/">Return home</a></p></div></article>
}
