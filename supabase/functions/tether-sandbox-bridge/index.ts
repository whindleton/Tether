// The provider gateway's legacy Supabase-JWT check is replaced by strict Vercel
// OIDC validation for this new endpoint only. No unauthenticated database access.
import {createRemoteJWKSet,jwtVerify} from 'npm:jose@6.1.3';
import {ISSUER,AUDIENCE,SUBJECT,makeHandler} from './protocol.mjs';
const jwks=createRemoteJWKSet(new URL(ISSUER+'/.well-known/jwks'),{timeoutDuration:4000});
const verify=async(token:string)=>{
 const {payload}=await jwtVerify(token,jwks,{issuer:ISSUER,audience:AUDIENCE,subject:SUBJECT,algorithms:['RS256'],requiredClaims:['iat','nbf','exp','owner_id','project_id','environment','deployment_id']});
 return payload;
};
function getServiceKey(){
 const raw=Deno.env.get('SUPABASE_SECRET_KEYS');
 if(raw){const keys=JSON.parse(raw);if(typeof keys.default==='string')return keys.default}
 return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
}
Deno.serve(makeHandler({verify,getServiceKey}));
