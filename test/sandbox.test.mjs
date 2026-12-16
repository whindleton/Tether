import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeVault,authorize,view,transition,token,digest} from '../lib/sandbox.mjs';
const n=Date.now();
function fixture(method='file'){
 const {row,buyer,seller}=makeVault({title:'Example',terms:'Example delivery',amount:'250',kind:'p2p',split:'split',method});
 return {row:{...row,status:'draft',revision:0,expires_at:new Date(n+86400000).toISOString()},buyer,seller}
}
test('separate, expired and unrelated capabilities; view omits secrets',()=>{
 const {row,buyer,seller}=fixture();
 assert.equal(authorize(row,buyer,n),'buyer');assert.equal(authorize(row,seller,n),'seller');
 assert.throws(()=>authorize(row,token(),n));assert.throws(()=>authorize(row,buyer,n+86400000));
 const v=view(row,'buyer');assert.equal(v.role,'buyer');assert.ok(!('buyer_hash' in v));assert.ok(!('seller_hash' in v));assert.ok(!('handoff_hash' in v));
});
test('server validates amount, terms and role; proof starts 48-hour deadline; dispute freezes',()=>{
 assert.throws(()=>makeVault({title:'',terms:'x',amount:'250',kind:'p2p',split:'split',method:'file'}));
 assert.throws(()=>makeVault({title:'x',terms:'x',amount:'10.001',kind:'p2p',split:'split',method:'file'}));
 let {row,buyer,seller}=fixture();assert.throws(()=>transition(row,seller,{event:'fund'},n));
 row={...row,...transition(row,buyer,{event:'fund'},n).patch};assert.equal(row.status,'funded');
 assert.throws(()=>transition(row,buyer,{event:'fund'},n));assert.throws(()=>transition(row,buyer,{event:'submit',proof:'a'},n));assert.throws(()=>transition(row,seller,{event:'submit',proof:''},n));
 row={...row,...transition(row,seller,{event:'submit',proof:'Fictional proof'},n).patch};assert.equal(row.status,'proof_submitted');assert.equal(Date.parse(row.due_at),n+48*3600000);
 assert.throws(()=>transition(row,buyer,{event:'timer'},n+48*3600000));assert.throws(()=>transition(row,seller,{event:'confirm'},n));
 assert.equal(transition(row,buyer,{event:'confirm'},n).patch.status,'released');
 row={...row,...transition(row,buyer,{event:'dispute'},n).patch};assert.equal(row.status,'disputed');assert.throws(()=>transition(row,buyer,{event:'confirm'},n));
});
test('handoff is seller-issued, hashed, buyer-confirmed, one-use, and revocable by dispute',()=>{
 let {row,buyer,seller}=fixture('qr');row={...row,...transition(row,buyer,{event:'fund'},n).patch};
 assert.throws(()=>transition(row,buyer,{event:'handoff'},n));
 const issued=transition(row,seller,{event:'handoff'},n);row={...row,...issued.patch};
 assert.equal(row.handoff_hash,digest(issued.handoff));assert.throws(()=>transition(row,seller,{event:'handoff'},n));assert.throws(()=>transition(row,buyer,{event:'confirm',handoff:token()},n));assert.throws(()=>transition(row,seller,{event:'confirm',handoff:issued.handoff},n));
 const next=transition(row,buyer,{event:'confirm',handoff:issued.handoff},n).patch;assert.equal(next.status,'released');assert.equal(next.handoff_hash,null);assert.throws(()=>transition({...row,...next},buyer,{event:'confirm',handoff:issued.handoff},n));assert.throws(()=>transition({...row,...transition(row,seller,{event:'dispute'},n).patch},buyer,{event:'confirm',handoff:issued.handoff},n));
});
