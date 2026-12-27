import { and, eq, inArray, isNull } from 'drizzle-orm';
import { activeContentOperationPostIds } from '@/lib/server/community-ops';
import { findPost } from '@/lib/server/data/posts';
import { getDatabase } from '@/lib/server/db/client';
import { posts } from '@/lib/server/db/schema';
import { fromServerFeedItem } from '@/lib/community/server-feed-normalizer';
import type { ServerFeedItem } from '@/lib/community/types';

export async function homeEditorialContent(viewerId:string,mode:'latest'|'recommended'){
 const slots=await activeContentOperationPostIds(['home_featured','recommended']);
 const ids=mode==='recommended'?[...slots.recommended,...slots.home_featured]:slots.home_featured;
 if(!ids.length)return null;
 const publicRows=await getDatabase().select({id:posts.id}).from(posts).where(and(inArray(posts.id,ids),eq(posts.auditStatus,'approved'),eq(posts.moderationVisibility,'public'),eq(posts.visibility,'public'),eq(posts.publicationState,'published'),isNull(posts.deletedAt)));
 const allowed=new Set(publicRows.map(p=>p.id));
 for(const id of ids){if(!allowed.has(id))continue;const post=await findPost(id,viewerId);if(post)return fromServerFeedItem(JSON.parse(JSON.stringify(post)) as ServerFeedItem);}
 return null;
}
