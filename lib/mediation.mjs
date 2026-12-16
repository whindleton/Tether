// A deterministic, no-cost sandbox negotiation exercise, not an AI decision.
export function proposal(row){
 if(!row.buyer_position||!row.seller_position)return null;
 const sellerPercent=Math.round((row.buyer_position.sellerPercent+row.seller_position.sellerPercent)/2);
 const sellerCents=Math.round(row.amount_cents*sellerPercent/100);
 return {sellerPercent,sellerCents,buyerCents:row.amount_cents-sellerCents,method:'midpoint',binding:false,
  note:'Arithmetic midpoint of both requested seller shares. Not a finding about evidence, legal rights or payment entitlement.'};
}
