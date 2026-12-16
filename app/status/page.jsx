'use client';
import {useEffect,useState} from 'react';
export default function Status(){
 const [status,setStatus]=useState(null),[error,setError]=useState(false),[busy,setBusy]=useState(false);
 async function check(){setBusy(true);setError(false);try{const r=await fetch('/api/sandbox/readiness',{cache:'no-store'});if(!r.ok)throw Error();setStatus(await r.json())}catch{setStatus(null);setError(true)}finally{setBusy(false)}}
 useEffect(()=>{check()},[]);
 const storage=status?.persistentVaults==='ready'?'Connection verified':status?.persistentVaults==='unavailable'?'Connection failed':'Awaiting secure setup';
 return <article><div className="panel"><p className="eyebrow">SANDBOX HEALTH</p><h2>Connection status</h2><p className="notice">No real payments, transfers or external AI calls are enabled.</p>{status&&<div className="quote"><p>Test deal storage <strong>{storage}</strong></p>{status.creatorAccess&&<p>Tester access <strong>{status.creatorAccess==='configured'?'Configured':'Awaiting tester key'}</strong></p>}<p>Payment provider <strong>Disabled</strong></p><p>Hourly release <strong>Not scheduled</strong></p><p>Mediation <strong>Nonbinding demo</strong></p></div>}{status?.persistentVaults==='not_configured'&&<p>The private storage connection has not been established. Test the browser demo in the meantime.</p>}{status?.creatorAccess==='not_configured'&&<p>Storage setup is separate from the invitation key. Choose a private tester access key in Vercel before creating deals.</p>}{error&&<p role="alert" className="notice">Unable to check status. Try again.</p>}<div className="actions"><button onClick={check} disabled={busy}>{busy?'Checking…':'Check again'}</button><a href="/demo">Try the browser demo</a><a href="/">Return home</a></div></div></article>
}
