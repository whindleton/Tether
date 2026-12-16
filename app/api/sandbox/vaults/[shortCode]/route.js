import {workloadToken,get,change,bearer,body,error,result} from '../../../../../lib/sandbox-store.mjs';
export const runtime='nodejs';
export async function GET(request,{params}){
 try{return result(await get((await params).shortCode,bearer(request),workloadToken(request)))}catch(e){return error(e)}
}
export async function POST(request,{params}){
 try{return result(await change((await params).shortCode,bearer(request),await body(request),workloadToken(request)))}catch(e){return error(e)}
}
