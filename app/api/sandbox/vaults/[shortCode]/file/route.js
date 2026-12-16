import {workloadToken,fileDownload,bearer,error} from '../../../../../../lib/sandbox-store.mjs';
export const runtime='nodejs';
export async function GET(request,{params}){
 try{return await fileDownload((await params).shortCode,bearer(request),workloadToken(request))}catch(e){return error(e)}
}
