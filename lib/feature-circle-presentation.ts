import { isCampusRealLifeDiscoverable } from './campus-real-life';
import { formatCampusDateTime } from './campus-time';

export type FeaturePostSummary = {
  id: string; type: string; status: string; title: string; summary: string;
  featureData: Record<string, unknown>;
};
export type FeaturePostStateFilter = 'all' | 'available' | 'ended';
const endedLabels: Record<string,string> = {
  sold:'已售出', completed:'已完成', cancelled:'已取消', resolved:'已找回',
  expired:'已过期', closed:'已结束', stopped:'已停止', deleted:'已删除',
  in_progress:'协作中', reserved:'交付中', found:'已找回', claimed:'已认领',
};
const activeLabels: Record<string,string> = {
  market:'可联系', errand:'等待响应', skills:'可预约', buddy:'正在招募', lost:'寻找中', treehole:'匿名表达',
};
function text(data:Record<string,unknown>,...keys:string[]) {
  for(const key of keys){ const value=data[key]; if(typeof value==='string' && value.trim())return value.trim(); }
  return '';
}
/** Projection only: participation permission is still checked by workflow APIs. */
export function describeFeaturePost(post:FeaturePostSummary,now=new Date()) {
  const data=post.featureData;
  let available=post.status==='active';
  let statusLabel=endedLabels[post.status] ?? (available ? activeLabels[post.type] ?? '正常展示' : post.status==='paused' ? '暂停预约' : '状态待确认');
  if(available && !isCampusRealLifeDiscoverable({type:post.type,featureData:{...data,status:post.status},now})){
    available=false; statusLabel='已过期';
  }
  if(post.type==='lost' && available)statusLabel=text(data,'kind','lostType')==='found' || text(data,'lostType')==='我捡到' ? '等待认领' : '寻找中';
  const fields: Record<string,Array<[string,string[]]>>={
    market:[['成色',['condition']],['交付',['location','pickupSpot']]],
    errand:[['互助',['helpType','category']],['地点',['location']],['时限',['expiresAt','deadline']],['酬谢',['reward','rewardDescription']]],
    skills:[['技能',['skillCategory','category']],['地点',['location']],['预约',['availability','serviceTime']]],
    buddy:[['活动',['buddyType','category']],['时间',['startsAt','time']],['地点',['location']]],
    lost:[['地点',['location']],['时间',['happenedAt','lostTime','time']],['物品',['itemType','category']]],
    treehole:[],
  };
  const details=(fields[post.type]??[]).flatMap(([label,keys])=>{
    const raw=text(data,...keys); if(!raw)return [];
    const value=(label==='时间' || label==='时限') && /^\d{4}-\d\d-\d\dT/.test(raw) ? formatCampusDateTime(raw) : raw;
    return [{label,value}];
  });
  return {available,statusLabel,details,price:text(data,'price')||null};
}
export function filterFeatureCirclePosts<T extends FeaturePostSummary>(items:T[],filter:{query:string;state:FeaturePostStateFilter},now=new Date()):T[]{
  const needle=filter.query.trim().toLocaleLowerCase();
  return items.filter(item=>{
    const presentation=describeFeaturePost(item,now);
    const matches=filter.state==='all' || (filter.state==='available' ? presentation.available : !presentation.available);
    return matches && (!needle || [item.title,item.summary,...presentation.details.map(d=>d.value)].join(' ').toLocaleLowerCase().includes(needle));
  });
}
export function mergeFeaturePages<T extends {id:string}>(pages:Array<{items:T[]}>):T[]{
  const seen=new Set<string>();
  return pages.flatMap(page=>page.items.filter(item=>{if(seen.has(item.id))return false;seen.add(item.id);return true;}));
}
