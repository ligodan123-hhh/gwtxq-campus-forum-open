"use client";

import Image from "next/image";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";

import { IdentityMark } from "@/components/identity-mark";
import { MockSheet } from "@/components/mock-sheet";
import { RelationshipButton } from "@/components/relationship-button";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api-client";
import type {
  SocialGraphListType,
  SocialGraphListViewModel,
} from "@/lib/social-graph";
import { mediaImageSrc } from "@/lib/media-variants";

export function RelationshipListSheet({
  ownerUserId,
  type,
  open,
  onClose,
}: {
  ownerUserId: string;
  type: SocialGraphListType;
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["profile", ownerUserId, "relationships", type],
    queryFn: () => apiRequest<SocialGraphListViewModel>(
      `/api/profiles/${ownerUserId}/relationships?type=${type}`,
    ),
    enabled: open,
    staleTime: 10_000,
  });
  return (
    <MockSheet
      open={open}
      title={type === "following" ? "关注的人" : "粉丝"}
      description={type === "following" ? "看看他正在关注哪些同学。" : "看看哪些同学关注了他。"}
      surface="solid"
      onClose={onClose}
    >
      {query.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">正在读取关注关系…</p> : null}
      {query.isError ? <p className="rounded-[14px] bg-destructive/10 px-3 py-4 text-sm text-destructive">这份关注列表暂时不可查看，可能是对方的隐私设置或网络状态发生了变化。</p> : null}
      <div className="grid gap-2.5">
        {(query.data?.items ?? []).map((item) => (
          <article key={item.userId} className="flex min-h-[68px] items-center gap-3 rounded-[16px] border border-border/55 bg-card px-3 py-2.5">
            <Link href={`/profile/${item.userId}`} className="flex min-w-0 flex-1 items-center gap-3" onClick={onClose}>
              <span className="relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/12 text-sm font-bold text-primary">
                {item.avatarUrl ? <Image src={mediaImageSrc(item.avatarUrl, "avatar_96") ?? item.avatarUrl} fill sizes="44px" alt={`${item.nickname}的头像`} className="object-cover" loading="lazy" /> : item.initials}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1">
                  <strong className="truncate text-sm">{item.nickname}</strong>
                  <IdentityMark identity={item.identityMark} variant="icon" interactive={false} />
                </span>
                <span className="mt-0.5 block truncate text-xs text-muted-foreground">@{item.handle}{item.relationship === "mutual" ? " · 互相关注" : item.followsYou ? " · 关注了你" : ""}</span>
              </span>
            </Link>
            {item.canMessage ? (
              <Button asChild variant="ghost" size="icon" className="size-10 shrink-0 rounded-full">
                <Link href={`/messages?mode=chat&type=dm&user=${item.userId}`} aria-label={`私信 ${item.nickname}`} onClick={onClose}><Mail className="size-4" /></Link>
              </Button>
            ) : null}
            <RelationshipButton
              userId={item.userId}
              initialFollowing={item.following}
              followsYou={item.followsYou}
              compact
              onCanonicalChange={() => {
                void queryClient.invalidateQueries({ queryKey: ["profile"] });
                void queryClient.invalidateQueries({ queryKey: ["feed"] });
              }}
            />
          </article>
        ))}
        {query.isSuccess && query.data.items.length === 0 ? <p className="rounded-[14px] bg-secondary/45 px-3 py-8 text-center text-sm text-muted-foreground">这里暂时还没有可展示的同学。</p> : null}
      </div>
    </MockSheet>
  );
}
