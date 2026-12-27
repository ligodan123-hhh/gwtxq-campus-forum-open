"use client";

import Link from 'next/link';
import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, Plus, Search, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FeatureCircleFeed } from '@/components/feature-circle-feed';
import { CampusRealLifeDiscoveryFilters } from '@/components/campus-real-life-discovery-filters';
import { FEATURE_CIRCLE_DEFINITIONS, FEATURE_CIRCLE_META } from '@/lib/circle-hub';
import { filterFeatureCirclePosts, mergeFeaturePages, type FeaturePostStateFilter } from '@/lib/feature-circle-presentation';
import { matchesCampusRealLifeDiscovery, type CampusRealLifeDiscoveryFilter } from '@/lib/campus-real-life';
import { apiRequest } from '@/lib/api-client';
import type { ServerFeedItem } from '@/lib/community/types';
import { useAppBootstrap } from '@/hooks/use-app-bootstrap';
import { isPublishTypePublic } from '@/lib/platform-features';
import { cn } from '@/lib/utils';

type FeedPage={items:ServerFeedItem[];nextCursor:string|null};
const accents:Record<string,string>={gold:'bg-[var(--tint-gold)] border-[var(--tint-gold-border)] text-foreground',coral:'bg-[var(--tint-coral)] border-[var(--tint-coral-border)] text-foreground',blue:'bg-[var(--tint-blue)] border-[var(--tint-blue-border)] text-foreground',teal:'bg-[var(--tint-teal)] border-[var(--tint-teal-border)] text-foreground',mint:'bg-[var(--tint-mint)] border-[var(--tint-mint-border)] text-foreground',ink:'bg-[var(--tint-ink)] border-[var(--tint-ink-border)] text-foreground'};
const filters:Array<{key:FeaturePostStateFilter;label:string}>=[{key:'available',label:'可参与'},{key:'all',label:'全部状态'},{key:'ended',label:'暂不可参与'}];

export function ServerFeatureCircleClient({slug,returnHref}:{slug:string;returnHref?:string|null}){
 const definition=FEATURE_CIRCLE_DEFINITIONS.find(item=>item.slug===slug);
 const bootstrap=useAppBootstrap();
 const [query,setQuery]=useState('');
 const [state,setState]=useState<FeaturePostStateFilter>('available');
 const [aboutOpen,setAboutOpen]=useState(false);
 const [discoveryFilter,setDiscoveryFilter]=useState<CampusRealLifeDiscoveryFilter>({window:'recruiting'});
 const feed=useInfiniteQuery({
  queryKey:['feature-circle',slug,'pages'],initialPageParam:null as string|null,
  queryFn:({pageParam,signal})=>{const params=new URLSearchParams({mode:'latest',type:definition?.featureType??'',limit:'20'});if(pageParam)params.set('cursor',pageParam);return apiRequest<FeedPage>(`/api/feed?${params}`,{signal});},
  getNextPageParam:last=>last.nextCursor??undefined,enabled:Boolean(definition),retry:1,
 });
 if(!definition||!definition.featureType)return <p className="p-6 text-center">功能圈不存在。</p>;
 const type=definition.featureType;
 const meta=FEATURE_CIRCLE_META[type];
 const accent=accents[definition.accent]??accents.ink;
 const publishPublic=isPublishTypePublic(bootstrap.data?.features,type);
 const all=mergeFeaturePages(feed.data?.pages??[]);
 const filtered=filterFeatureCirclePosts(all,{query,state});
 const campusFilter=(type==='buddy'||type==='errand')&&state==='available';
 const items=campusFilter ? filtered.filter(item=>matchesCampusRealLifeDiscovery({type,featureData:{...item.featureData,status:item.status},filter:discoveryFilter})) : filtered;
 const publishHref=`/post/new?type=${type}&from=${encodeURIComponent(`/circles/${slug}`)}`;
 return <div className="mx-auto min-h-dvh w-full max-w-[640px] space-y-4 pb-4" data-testid="server-feature-circle">
  <header className={cn('rounded-[22px] p-4',type==='treehole'?'bg-letter text-letter-foreground':'bg-card')}>
   <div className="mb-3 flex items-center justify-between gap-2">
    <Link href={returnHref??'/circles?tab=features'} className="inline-flex min-h-11 items-center gap-1 text-sm font-medium"><ArrowLeft className="size-4"/>功能圈</Link>
    <Link href="/me/tasks" className="inline-flex min-h-11 items-center text-sm font-medium">我的协作</Link>
   </div>
   <h1 className="text-2xl font-black tracking-tight">{definition.name}</h1>
   <p className={cn('mt-1 text-sm leading-6',type==='treehole'?'text-letter-foreground/70':'text-muted-foreground')}>{meta.tagline}</p>
   <div className="mt-3 flex gap-2">
    {publishPublic ? <Button asChild className="press min-h-11 flex-1 rounded-[12px]"><Link href={publishHref}><Plus className="size-4"/>发布{type==='market'?'闲置':type==='buddy'?'招募':type==='lost'?'失物信息':type==='skills'?'技能':type==='treehole'?'树洞':'互助'}</Link></Button> : null}
    <Button asChild variant="outline" className={cn('press min-h-11 rounded-[12px]',type==='treehole'&&'border-white/20 bg-transparent text-letter-foreground hover:bg-white/10')}><Link href="/creator-center">管理我的内容</Link></Button>
   </div>
  </header>
  <section className="space-y-3" aria-label="筛选功能圈内容">
   <label className="relative block"><Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" aria-hidden/><Input aria-label="搜索已加载内容" value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索已加载内容、地点或类别" className="h-11 rounded-[14px] border-border bg-card pl-9 text-[15px]"/></label>
   {type!=='treehole' ? <div className="flex flex-wrap gap-2" aria-label="内容状态">{filters.map(option=><button type="button" key={option.key} onClick={()=>setState(option.key)} aria-pressed={state===option.key} className={cn('press h-9 rounded-full px-3.5 text-[13px] font-bold transition-colors',state===option.key?'bg-foreground text-background':'bg-card text-secondary-foreground')}>{option.label}</button>)}</div> : null}
   {campusFilter ? <CampusRealLifeDiscoveryFilters type={type} value={discoveryFilter} onChange={setDiscoveryFilter}/> : null}
  </section>
  <section aria-label="功能圈内容" aria-busy={feed.isFetching} className="space-y-3">
   <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{feed.isPending?'正在加载内容':`已加载 ${all.length} 条 · 当前匹配 ${items.length} 条`}</span><button type="button" disabled={feed.isFetching} onClick={()=>void feed.refetch()} className="inline-flex min-h-11 items-center gap-1 px-2 disabled:opacity-50"><RefreshCw className="size-3.5"/>刷新</button></div>
   {feed.isError ? <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"><p>{feed.isFetchNextPageError?'后续内容加载失败，已加载内容仍保留。':all.length?'刷新失败，当前保留上次加载的内容。':'内容加载失败，请重试。'}</p><Button type="button" variant="outline" className="mt-2 min-h-11" disabled={feed.isFetching} onClick={()=>void(feed.isFetchNextPageError?feed.fetchNextPage():feed.refetch())}>重试加载</Button></div> : null}
   {feed.isPending ? <div className="grid gap-3" aria-label="正在加载内容">{[0,1,2].map(i=><div key={i} className="h-36 animate-pulse rounded-2xl bg-secondary"/>)}</div> : items.length ? <FeatureCircleFeed items={items} accent={accent}/> : !feed.isError ? <div className="rounded-2xl border border-dashed border-border p-6 text-center"><p className="font-semibold">{all.length?'没有匹配当前筛选的内容':'这里暂时没有内容'}</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{all.length?'试试其他状态或关键词，也可以继续加载更多。':'发布一条真实校园信息，或稍后再来看看。'}</p>{all.length ? <Button variant="outline" className="mt-3 min-h-11" onClick={()=>{setState('all');setQuery('');setDiscoveryFilter({window:'recruiting'});}}>清除筛选</Button> : publishPublic ? <Button asChild className="mt-3 min-h-11"><Link href={publishHref}>发布第一条内容</Link></Button> : null}</div> : null}
   {feed.hasNextPage ? <Button type="button" variant="outline" className="min-h-11 w-full rounded-xl" disabled={feed.isFetching} onClick={()=>void feed.fetchNextPage()}>{feed.isFetchingNextPage?'正在加载…':'加载更多内容'}</Button> : all.length>0 ? <p className="py-2 text-center text-xs text-muted-foreground">已加载全部内容</p> : null}
  </section>
  <details className="rounded-xl border border-border px-4" open={aboutOpen} onToggle={e=>setAboutOpen(e.currentTarget.open)}><summary className="flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-semibold">圈子介绍与规范<ChevronDown className={cn('size-4 transition-transform',aboutOpen&&'rotate-180')}/></summary><div className="space-y-3 border-t border-border py-3 text-sm leading-6"><ul className="list-inside list-disc text-muted-foreground">{meta.rules.map(rule=><li key={rule}>{rule}</li>)}</ul><dl>{meta.faq.map(item=><div key={item.q} className="mt-2"><dt className="font-semibold">{item.q}</dt><dd className="text-muted-foreground">{item.a}</dd></div>)}</dl></div></details>
 </div>;
}
