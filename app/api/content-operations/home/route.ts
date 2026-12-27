import { withApi } from '@/lib/server/api-response';
import { requireViewer } from '@/lib/server/auth/session';
import { homeEditorialContent } from '@/lib/server/home-editorial';

export async function GET(request:Request){
 return withApi(async()=>{
  const viewer=await requireViewer();
  const mode=new URL(request.url).searchParams.get('mode');
  return homeEditorialContent(viewer.user.id,mode==='recommended'?'recommended':'latest');
 });
}
