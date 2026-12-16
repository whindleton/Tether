import {test} from 'node:test';
import {fees,advance} from '../lib/demo.mjs';
function checkCases(fees,advance){
 let count=0;
 const eq=(a,b)=>{if(a!==b)throw Error("Expected "+b+", received "+a);count++};
 const rejects=(f)=>{let threw=false;try{f()}catch{threw=true}eq(threw,true)};
 eq(fees(10000,"p2p","split").fee,200);
 eq(fees(1000000,"p2p","buyer").fee,4900);
 eq(fees(1000000,"b2b","seller").fee,15000);
 eq(fees(12300,"p2p","split").buyerTotal,12400);
 const odd=fees(20100,"p2p","split");eq(odd.buyerFee+odd.sellerFee,odd.fee);
 eq(odd.buyerTotal-odd.sellerNet,odd.fee);
 rejects(()=>fees(0,"p2p","split"));
 rejects(()=>fees(1,"p2p","seller"));
 rejects(()=>fees(10000,"p2p","other"));
 const draft={method:"file",status:"draft"};
 rejects(()=>advance(draft,"fund","seller",0));
 const funded=advance(draft,"fund","buyer",0);eq(funded.status,"funded");
 rejects(()=>advance(funded,"fund","buyer",0));
 const proof=advance(funded,"submit","seller",100);eq(proof.dueAt,172800100);
 rejects(()=>advance(proof,"timer","system",172800099));
 rejects(()=>advance(proof,"timer","buyer",172800100));
 eq(advance(proof,"timer","system",172800100).status,"released");
 const dispute=advance(proof,"dispute","buyer",101);eq(dispute.status,"disputed");
 rejects(()=>advance(dispute,"timer","system",172800100));
 rejects(()=>advance(dispute,"confirm","buyer",172800100));
 eq(advance(proof,"confirm","buyer",101).status,"released");
 const qr=advance({method:"qr",status:"draft"},"fund","buyer",0);
 rejects(()=>advance(qr,"confirm","seller",1));eq(advance(qr,"confirm","buyer",1).status,"released");
 return count;
}
test('Fee arithmetic and simulated transaction safety checks',()=>{checkCases(fees,advance)});

