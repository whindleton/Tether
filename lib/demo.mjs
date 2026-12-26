// Simulation only. Never use browser state as payment authority.
export function fees(cents,kind,split){
 if(!Number.isSafeInteger(cents)||cents<1||cents>100000000) throw Error("Enter an amount between $0.01 and $1,000,000.");
 if(!["p2p","b2b"].includes(kind)||!["split","buyer","seller"].includes(split)) throw Error("Invalid fee selection.");
 const raw=Math.max(200,Math.round(cents*15/1000));
 const fee=kind==="p2p"?Math.min(4900,raw):raw;
 const buyerFee=split==="buyer"?fee:split==="seller"?0:Math.ceil(fee/2);
 const sellerFee=fee-buyerFee;
 if(cents<=sellerFee) throw Error("Amount must leave positive seller proceeds.");
 return {fee,buyerTotal:cents+buyerFee,sellerNet:cents-sellerFee,buyerFee,sellerFee};
}
export function advance(deal,event,actor,now){
 if(!Number.isSafeInteger(now)||now<0)throw Error("Invalid time");
 const {status,method}=deal;
 if(event==="fund"&&status==="draft"&&actor==="buyer")return {...deal,status:"funded"};
 if(event==="submit"&&status==="funded"&&actor==="seller"&&method==="file")return {...deal,status:"proof_submitted",dueAt:now+48*3600000};
 if(event==="confirm"&&actor==="buyer"&&((status==="funded"&&method==="qr")||status==="proof_submitted"))return {...deal,status:"released"};
 if(event==="dispute"&&["buyer","seller"].includes(actor)&&["funded","proof_submitted"].includes(status))return {...deal,status:"disputed"};
 if(event==="timer"&&actor==="system"&&status==="proof_submitted"&&Number.isSafeInteger(deal.dueAt)&&now>=deal.dueAt)return {...deal,status:"released"};
 throw Error("Action not allowed for this role or transaction state.");
}

