"use client";

import Link from 'next/link';
import { ArrowUpRight, MessageCircle } from 'lucide-react';
import { MarketPricing } from '@/components/market-pricing';
import { BuddyTicket } from '@/components/community-content-card';
import { IdentityMark } from '@/components/identity-mark';
import { fromServerFeedItem } from '@/lib/community/server-feed-normalizer';
import type { ServerFeedItem } from '@/lib/community/types';
import { describeFeaturePost } from '@/lib/feature-circle-presentation';
import { mediaImageSrc } from '@/lib/media-variants';
import { cn } from '@/lib/utils';

export function FeatureCircleFeed({items,accent}:{items:ServerFeedItem[];accent:string}){
 return <div className="grid gap-3" data-testid="feature-circle-feed">{items.map(raw=>{
  const item=fromServerFeedItem(raw);
  const presentation=describeFeaturePost(raw);
  const market=raw.type==='market';
  const anonymous=raw.anonymous===true;
  const media=raw.media.find(m=>m.id===raw.coverMediaId)??raw.media[0];
  const src=mediaImageSrc(media?.publicUrl,'thumb');
  return <article key={raw.id} data-testid="feature-content-card" className={cn("relative overflow-hidden rounded-[18px]",raw.type==='treehole'?'bg-letter text-letter-foreground':'bg-card')}>
   <Link href={item.detailHref} prefetch={false} aria-label={`查看${item.title}`} className="tap-feedback block p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
    <div className={cn('flex gap-3',market&&'items-start')}>
     {market&&src ? <img src={src} alt={item.title} loading="lazy" decoding="async" className="size-24 shrink-0 rounded-xl bg-secondary object-cover"/> : null}
     <div className="min-w-0 flex-1">
      <div className="mb-2 flex items-center justify-between gap-2">
       <span className={cn('rounded-[6px] px-2 py-1 text-xs font-bold',presentation.available?'bg-primary/10 text-primary':'bg-secondary text-muted-foreground')} data-accent={accent ? 'feature' : undefined}>{presentation.statusLabel}</span>
       <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden/>
      </div>
      <h2 className={cn("break-words text-[17px] font-bold leading-6",raw.type==='treehole'?'text-letter-foreground':'text-foreground')}>{item.title}</h2>
      {item.summary ? <p className="mt-1.5 line-clamp-2 break-words text-sm leading-6 text-muted-foreground">{item.summary}</p> : null}
      {market&&item.marketPricing ? <MarketPricing pricing={item.marketPricing} tag className="mt-2.5 min-w-0"/> : raw.type==='skills'&&presentation.price ? <p className="mt-2 text-sm font-semibold text-foreground">{presentation.price}</p> : null}
      {raw.type==='buddy' ? <BuddyTicket content={item}/> : null}
     </div>
    </div>
    {presentation.details.length ? <dl className="mt-3 grid gap-1.5 border-t border-border/40 pt-3 text-xs">{presentation.details.map(detail=><div key={detail.label} className="flex gap-3"><dt className="w-8 shrink-0 text-muted-foreground">{detail.label}</dt><dd className="min-w-0 break-words leading-5 text-foreground/85">{detail.value}</dd></div>)}</dl> : null}
    <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
     <span className="truncate">{anonymous?'匿名同学':item.author.name}</span>
     {!anonymous&&raw.author.identityMark ? <IdentityMark identity={raw.author.identityMark} variant="icon"/> : null}
     <span className="ml-auto shrink-0">{item.createdAt}</span>
     <span className="flex shrink-0 items-center gap-1"><MessageCircle className="size-3.5" aria-hidden/>{raw.stats.comments}</span>
    </div>
   </Link>
  </article>;
 })}</div>;
}
