import {releaseDue,bearer,error,result} from '../../../../lib/sandbox-store.mjs';
export const runtime='nodejs';
// Server job only. No schedule installed and no actual money moves.
export async function GET(request){
 try{return result(await releaseDue(bearer(request)))}catch(e){return error(e)}
}
