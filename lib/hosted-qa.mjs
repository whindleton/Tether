// Browser-side operator test. Uses only the same invitation-protected sandbox API
// as an ordinary tester. It never requests real payments or stores credentials.
export const QA_CHECKS=[
 'Create fictional QR deal and verify participant isolation',
 'Reject seller funding; simulate buyer funding',
 'Reject invalid QR and accept one-use handoff',
 'Reject QR replay and verify both participants see release',
 'Create fictional file deal and reject premature approval',
 'Submit evidence, verify deadline and private download',
 'Approve delivery and verify released state',
 'Create fictional dispute deal and submit delivery',
 'Freeze release and reject unauthorized evidence access',
 'Submit private positions and verify nonbinding proposal',
 'Acknowledge proposal without releasing the deal',
 'Replace a private role link without changing the disputed vault',
];
const API='/api/sandbox/vaults';
const wrongToken='0'.repeat(64);
class QaHttpFailure extends Error{constructor(actual,expected){super('Unexpected HTTP response.');this.actual=actual;this.expected=expected;}}
const ensure=(condition)=>{if(!condition)throw new Error('Unexpected response or state')};
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
async function sha(text){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)));
 return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
}
export async function runHostedQa(creatorKey,{fetcher=fetch,onResult=()=>{}}={}){
 if(typeof creatorKey!=='string'||creatorKey.length<32||creatorKey.length>200)throw Error('Enter your private tester access key.');
 const outcomes=[];
 let active=0;
 async function request(path,{method='GET',secret,body,expected=200,raw=false}={}){
  const r=await fetcher(path,{method,headers:{...(secret?{Authorization:'Bearer '+secret}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(20000)});
  if(r.status!==expected)throw new QaHttpFailure(r.status,expected);
  return raw?r:r.json();
 }
 async function create(method,label){
  const d=await request(API,{method:'POST',expected:201,body:{creatorKey,title:'Sandbox QA: '+label,terms:'Fictional automated quality check only. No actual item or payment.',amount:'100.00',kind:'p2p',split:'split',method}});
  ensure(hex(d.code,24)&&hex(d.buyer,64)&&hex(d.seller,64)&&d.buyer!==d.seller);return d;
 }
 const path=d=>API+'/'+d.code;
 const read=(d,secret,expected=200)=>request(path(d),{secret,expected});
 const action=(d,secret,event,expected=200)=>request(path(d),{method:'POST',secret,body:event,expected});
 const file=(d,secret,expected=200)=>request(path(d)+'/file',{secret,expected,raw:true});
 const mark=(status,detail)=>{const item={label:QA_CHECKS[active],status,...(detail?{detail}:{})};outcomes.push(item);active++;onResult({...item});};
 try{
  const qr=await create('qr','QR handoff');
  const buyer=await read(qr,qr.buyer),seller=await read(qr,qr.seller);
  ensure(buyer.status==='draft'&&buyer.role==='buyer'&&seller.role==='seller'&&buyer.code===qr.code&&seller.code===qr.code&&!Object.hasOwn(buyer,'buyer_hash')&&!Object.hasOwn(seller,'seller_hash'));
  await read(qr,wrongToken,404);mark('pass');
  await action(qr,qr.seller,{event:'fund'},409);
  ensure((await action(qr,qr.buyer,{event:'fund'})).vault.status==='funded');mark('pass');
  const issued=await action(qr,qr.seller,{event:'handoff'});ensure(hex(issued.handoff,64));
  await action(qr,qr.buyer,{event:'confirm',handoff:wrongToken},403);
  ensure((await action(qr,qr.buyer,{event:'confirm',handoff:issued.handoff})).vault.status==='released');mark('pass');
  await action(qr,qr.buyer,{event:'confirm',handoff:issued.handoff},403);
  ensure((await read(qr,qr.buyer)).status==='released'&&(await read(qr,qr.seller)).status==='released');mark('pass');

  const delivery=await create('file','Digital delivery');
  await action(delivery,delivery.buyer,{event:'confirm'},409);
  ensure((await action(delivery,delivery.buyer,{event:'fund'})).vault.status==='funded');
  await action(delivery,delivery.buyer,{event:'confirm'},409);mark('pass');
  const proof={event:'submit',proof:'Fictional delivery confirmation.',file:{name:'qa-fixture.txt',text:'Synthetic QA evidence, no personal data.'}};
  const before=Date.now();
  await action(delivery,delivery.buyer,proof,409);
  const submitted=await action(delivery,delivery.seller,proof);
  const due=Date.parse(submitted.vault.due_at);
  ensure(submitted.vault.status==='proof_submitted'&&Math.abs(due-before-48*3600000)<120000&&submitted.vault.proofFile.sha256===await sha(proof.file.text));
  await file(delivery,qr.buyer,404);
  for(const secret of [delivery.buyer,delivery.seller]){
   const attachment=await file(delivery,secret);
   ensure(attachment.headers.get('content-disposition')?.startsWith('attachment')&&await attachment.text()===proof.file.text);
  }
  mark('pass');
  ensure((await action(delivery,delivery.buyer,{event:'confirm'})).vault.status==='released');
  ensure((await read(delivery,delivery.seller)).status==='released');mark('pass');

  const dispute=await create('file','Dispute isolation');
  await action(dispute,dispute.buyer,{event:'fund'});
  ensure((await action(dispute,dispute.seller,proof)).vault.status==='proof_submitted');mark('pass');
  ensure((await action(dispute,dispute.buyer,{event:'dispute'})).vault.status==='disputed');
  await action(dispute,dispute.buyer,{event:'confirm'},409);await file(dispute,delivery.seller,404);
  ensure((await read(dispute,dispute.seller)).status==='disputed');mark('pass');
  await action(dispute,dispute.buyer,{event:'position',sellerPercent:20,note:'Fictional buyer position'});
  await action(dispute,dispute.buyer,{event:'position',sellerPercent:90,note:'Rejected update'},409);
  const pos=await action(dispute,dispute.seller,{event:'position',sellerPercent:80,note:'Fictional seller position'});
  ensure(pos.vault.mediation.proposal.sellerPercent===50&&pos.vault.mediation.proposal.binding===false&&!JSON.stringify(pos).includes('Fictional buyer position'));mark('pass');
  await action(dispute,dispute.buyer,{event:'acknowledge'});
  const ack=await action(dispute,dispute.seller,{event:'acknowledge'});
  ensure(ack.vault.status==='disputed'&&ack.vault.mediation.bothAcknowledged);
  await action(dispute,dispute.buyer,{event:'confirm'},409);mark('pass');
  const replacement=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
  await action(dispute,dispute.buyer,{event:'rotate_access',replacement:dispute.seller},400);
  const rotated=await action(dispute,dispute.buyer,{event:'rotate_access',replacement});
  ensure(rotated.vault.status==='disputed'&&rotated.vault.mediation.bothAcknowledged&&!JSON.stringify(rotated).includes(replacement));
  await read(dispute,dispute.buyer,404);
  const newView=await read(dispute,replacement);
  ensure(newView.role==='buyer'&&newView.status==='disputed'&&newView.mediation.bothAcknowledged);
  ensure((await read(dispute,dispute.seller)).role==='seller');
  await action(dispute,replacement,{event:'confirm'},409);mark('pass');
 }catch(e){
  mark('fail',e instanceof QaHttpFailure?'HTTP '+e.actual+' (expected '+e.expected+')':'Unexpected response, state, or transport failure.');
 }
 return {passed:outcomes.filter(x=>x.status==='pass').length,total:QA_CHECKS.length,outcomes};
}
