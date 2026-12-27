"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  Clock,
  MapPin,
  PackageCheck,
  Search,
  Star,
  UserCheck,
  UsersRound,
  X,
  XCircle,
} from "lucide-react";

import { FeedCard } from "@/components/feed-card";
import { CampusRealLifeDiscoveryFilters } from "@/components/campus-real-life-discovery-filters";
import { IdentityMark } from "@/components/identity-mark";
import { MockDialog } from "@/components/mock-dialog";
import { MockSheet } from "@/components/mock-sheet";
import { MarketPricing } from "@/components/market-pricing";
import {
  getProfileHref,
  ProfileAvatarLink,
} from "@/components/profile-avatar-link-mock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useMockStore } from "@/hooks/use-mock-store";
import {
  EmptyState,
  FeaturePublishButton,
  featureItemHref,
  MiniTabs,
  ModuleIntro,
  publishHref,
  SafetyNote,
} from "@/components/function-circles/module-primitives";
import {
  localBuddyMatches,
  localErrandTasks,
  localLostFoundEntries,
  localMarketGoods,
  localSkillServices,
} from "@/lib/community/function-circle-adapters";
import {
  errandStatuses,
  lostFoundKinds,
  marketCategories,
  skillTypes,
  treeholeMoods,
  type BuddyMatch,
  type ErrandTask,
  type LostFoundEntry,
  type MarketGood,
  type SkillService,
} from "@/lib/mock-function-circles";
import { getAllUsers, homeFeed, profiles, type Circle, type HomeFeedItem } from "@/lib/mock-data";
import { applyPostInteractions, getFunctionPostStatus, getFunctionPosts, isExpired, isUserBlocked, type MockStoreState } from "@/lib/mock-store";
import { cn } from "@/lib/utils";
import { identityMarkFromVerificationRecords } from "@/lib/identity-recognition";
import { buildMarketPricing } from "@/lib/market-pricing";
import {
  matchesCampusRealLifeDiscovery,
  type CampusRealLifeDiscoveryFilter,
} from "@/lib/campus-real-life";

/** 统一中性灰渐变占位，告别花哨配色，保持简约高级感 */
const neutralCover = "bg-gradient-to-br from-secondary/70 to-secondary/30";

function FunctionIdentityMark({ userId }: { userId?: string }) {
  if (!userId) return null;
  const user = getAllUsers().find((item) => item.id === userId);
  return (
    <IdentityMark
      status={user?.campusAccessStatus}
      identity={identityMarkFromVerificationRecords(
        userId,
        user?.identityVerifications,
        user?.campusAccessStatus,
      )}
      compact
    />
  );
}

function PastTransactionsSection({
  goods,
  state,
  showPastTransactions,
  setShowPastTransactions,
  setReviewTarget,
}: {
  goods: MarketGood[];
  state: MockStoreState;
  showPastTransactions: boolean;
  setShowPastTransactions: (show: boolean) => void;
  setReviewTarget: (target: { productId: string; sellerName: string } | null) => void;
}) {
  const soldItems = useMemo(() => {
    return goods.filter((item) => {
      const marketStatus = state.functionInteractions.marketStatusById[item.id] || item.status;
      return marketStatus === "已售出";
    });
  }, [goods, state.functionInteractions.marketStatusById]);

  function getUserName(userId: string): string {
    const profile = profiles.find((p) => p.id === userId);
    return profile?.nickname || userId;
  }

  if (soldItems.length === 0) return null;

  return (
    <div className="grid gap-3">
      <button
        type="button"
        className="flex items-center justify-between rounded-[14px] bg-secondary/40 p-3 text-sm font-semibold"
        onClick={() => setShowPastTransactions(!showPastTransactions)}
      >
        <span>过往交易 ({soldItems.length})</span>
        <ChevronDown className={cn("size-4 transition-transform", showPastTransactions && "rotate-180")} />
      </button>
      {showPastTransactions ? (
        <div className="grid gap-2">
          {soldItems.map((item) => {
            const transaction = state.pendingTransactions.find((t) => t.productId === item.id);
            const review = state.marketReviews.find((r) => r.productId === item.id && r.reviewerId === state.profile.id);
            const isBuyer = transaction?.buyerId === state.profile.id;
            const isPending = transaction?.status === "pending";
            const isCompleted = transaction?.status === "completed";
            const buyerName = transaction?.buyerId ? getUserName(transaction.buyerId) : null;
            const transactionDate = transaction?.createdAt
              ? new Date(transaction.createdAt).toLocaleDateString("zh-CN")
              : null;

            return (
              <div key={item.id} className="rounded-[14px] border border-border/40 bg-card p-3 opacity-80 shadow-cardA">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{item.title}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.price} · {item.location}
                    </p>
                    {transaction ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {transactionDate}
                        {buyerName && ` · 买家：${buyerName}`}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Badge variant={isPending ? "secondary" : "outline"}>
                      {isPending ? "等待买家确认" : "已完成"}
                    </Badge>
                    {review ? (
                      <div className="flex items-center gap-1 text-xs text-primary">
                        <Star className="size-3 fill-primary" />
                        {review.rating}
                      </div>
                    ) : null}
                    {isBuyer && isPending ? (
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 rounded-full text-xs"
                        onClick={() => {
                          setReviewTarget({ productId: item.id, sellerName: item.sellerName });
                        }}
                      >
                        确认收货
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function MarketModule() {
  const { state, updateFunctionPostStatus, deletePost, markMarketSold, delistMarketItem, relistMarketItem, confirmMarketPurchase, submitMarketReview } = useMockStore();
  const [keyword, setKeyword] = useState("");
  const [category, setCategory] = useState("全部");
  const [sortKey, setSortKey] = useState<"latest" | "priceLow" | "priceHigh">("latest");
  const [selected, setSelected] = useState<MarketGood | null>(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void } | null>(null);
  const [showPastTransactions, setShowPastTransactions] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{ productId: string; sellerName: string } | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const goods = useMemo(
    () => localMarketGoods(state).filter((item) => !isUserBlocked(state, item.sellerId)),
    [state],
  );

  const sortOptions = [
    { key: "latest" as const, label: "最新" },
    { key: "priceLow" as const, label: "价格低" },
    { key: "priceHigh" as const, label: "价格高" },
  ];

  function parsePrice(priceStr: string): number {
    const match = priceStr.replace(/[^\d.]/g, "").match(/\d+(\.\d+)?/);
    return match ? parseFloat(match[0]) : NaN;
  }

  const filtered = useMemo(() => {
    const normalized = keyword.trim().toLowerCase();
    const result = goods.filter((item) => {
      const marketStatus = state.functionInteractions.marketStatusById[item.id] || item.status;
      const isActive = !marketStatus || marketStatus === "active";
      const categoryMatch = category === "全部" ? isActive : item.category === category && isActive;
      const textMatch =
        !normalized ||
        [item.title, item.description, item.condition, item.location, item.sellerName, ...item.tags]
          .join(" ")
          .toLowerCase()
          .includes(normalized);
      return categoryMatch && textMatch;
    });

    return [...result].sort((a, b) => {
      if (sortKey === "latest") {
        const aTime = a.createdAt ?? a.listedAt ?? "";
        const bTime = b.createdAt ?? b.listedAt ?? "";
        return bTime.localeCompare(aTime);
      }
      const aPrice = parsePrice(a.price);
      const bPrice = parsePrice(b.price);
      const aValid = Number.isFinite(aPrice);
      const bValid = Number.isFinite(bPrice);
      if (!aValid && !bValid) return 0;
      if (!aValid) return 1;
      if (!bValid) return -1;
      return sortKey === "priceLow" ? aPrice - bPrice : bPrice - aPrice;
    });
  }, [category, goods, keyword, sortKey, state.functionInteractions.marketStatusById]);

  const isOwnItem = (item: MarketGood) => item.sellerId === state.profile.id;

  return (
    <section className="grid gap-4">
      <ModuleIntro
        title="校园闲置刷物"
        description="教材、数码、宿舍小物和同学闲置，只做信息展示。"
        href={publishHref("market", "/circles/market")}
        action="发布二手"
      />
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={keyword}
            placeholder="搜索闲置好物"
            className="frosted-chipbar h-11 rounded-full border-0 pl-10 pr-9 text-sm shadow-none"
            onChange={(event) => setKeyword(event.target.value)}
          />
          {keyword ? (
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setKeyword("")}
            >
              <X className="size-4" />
            </button>
          ) : null}
        </div>
        <div className="relative">
          <button
            type="button"
            className="tap-feedback flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-card/80 px-3 text-sm font-medium text-muted-foreground"
            onClick={() => {
              const idx = sortOptions.findIndex((o) => o.key === sortKey);
              setSortKey(sortOptions[(idx + 1) % sortOptions.length].key);
            }}
          >
            <ArrowUpDown className="size-3.5" />
            {sortOptions.find((o) => o.key === sortKey)?.label}
          </button>
        </div>
      </div>
      <MiniTabs items={marketCategories} value={category} onChange={setCategory} />
      <SafetyNote>不提供支付担保，不介入线下交易；建议在校内公共区域面交。</SafetyNote>
      {filtered.length > 0 ? (
        <div className="grid grid-cols-2 gap-3">
          {filtered.map((item) => {
            const marketStatus = state.functionInteractions.marketStatusById[item.id] || item.status;
            const sold = marketStatus === "已售出";
            const delisted = marketStatus === "已下架";
            return (
              <Link
                key={item.id}
                href={featureItemHref(item.id)}
                className={cn(
                  "tap-feedback min-w-0 overflow-hidden rounded-[14px] border border-border/40 bg-card text-left shadow-cardA active:scale-[0.99]",
                  (sold || delisted) && "opacity-60",
                )}
              >
                <div className="relative flex aspect-square items-center justify-center bg-gradient-to-br from-secondary/70 to-secondary/30">
                  <span className="text-[12px] font-medium text-muted-foreground/70">{item.category}</span>
                  <span className="absolute left-2 top-2 rounded-full bg-black/45 px-1.5 py-0.5 text-[9px] font-semibold text-white backdrop-blur-sm">{item.condition}</span>
                  {sold ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-background/50 text-sm font-bold text-muted-foreground">已售出</span>
                  ) : null}
                  {delisted ? (
                    <span className="absolute inset-0 flex items-center justify-center bg-background/50 text-sm font-bold text-muted-foreground">已下架</span>
                  ) : null}
                </div>
                <div className="p-2.5">
                  <h3 className="line-clamp-2 min-h-[34px] text-[12.5px] font-medium leading-[1.4] text-foreground">{item.title}</h3>
                  <MarketPricing
                    pricing={buildMarketPricing(item.price, item.originalPrice)}
                    compact
                    className="mt-1.5"
                  />
                  <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-[10px] text-muted-foreground">{item.location} · {item.sellerName}</span>
                    <FunctionIdentityMark userId={item.sellerId} />
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="rounded-[14px] border border-border/40 bg-card p-5 text-center shadow-cardA">
          <p className="text-base font-black">没有找到相关闲置</p>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">试试其他分类或关键词</p>
          <FeaturePublishButton href={publishHref("market", "/circles/market")}>
            发布一个
          </FeaturePublishButton>
        </div>
      )}
      <PastTransactionsSection
        goods={goods}
        state={state}
        showPastTransactions={showPastTransactions}
        setShowPastTransactions={setShowPastTransactions}
        setReviewTarget={setReviewTarget}
      />
      {notice ? <p className="rounded-[12px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}
      <MockSheet
        open={Boolean(selected)}
        title={selected?.title ?? ""}
        description={selected ? `${selected.sellerName} · ${selected.listedAt}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (() => {
            const marketStatus = state.functionInteractions.marketStatusById[selected.id] || selected.status;
            const isSold = marketStatus === "已售出";
            const isDelisted = marketStatus === "已下架";

            return isOwnItem(selected) ? (
              <div className="grid gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="outline" className="h-12 rounded-[16px]">
                    <Link
                      href={`/creator-center/content/${selected.id}/edit?from=${encodeURIComponent("/circles/market")}`}
                      onClick={() => setSelected(null)}
                    >
                      编辑
                    </Link>
                  </Button>
                  <Button
                    type="button"
                    variant={isSold ? "secondary" : "default"}
                    className="h-12 rounded-[16px]"
                    disabled={isDelisted || isSold}
                    onClick={() => {
                      setConfirm({
                        title: "确认已售出？",
                        description: "售出后商品将移入过往交易，不再显示在市场列表中。买家将收到确认请求，双方确认后计入交易记录。",
                        action: () => {
                          markMarketSold(selected.id);
                          setNotice("已标记为已售出，等待买家确认。");
                          setSelected(null);
                        },
                      });
                    }}
                  >
                    {isSold ? "已售出" : "标记售出"}
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {isDelisted ? (
                    <Button
                      type="button"
                      className="h-12 rounded-[16px]"
                      onClick={() => {
                        relistMarketItem(selected.id);
                        setNotice("已重新上架。");
                        setSelected(null);
                      }}
                    >
                      重新上架
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-12 rounded-[16px]"
                      disabled={isSold}
                      onClick={() => {
                        setConfirm({
                          title: "下架商品",
                          description: "下架后其他同学将不会在市场看到它，但你可以随时重新上架。",
                          action: () => {
                            delistMarketItem(selected.id);
                            setNotice("已下架这条闲置。");
                            setSelected(null);
                          },
                        });
                      }}
                    >
                      下架
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 rounded-[16px] text-destructive"
                    onClick={() => {
                      setConfirm({
                        title: "删除闲置",
                        description: "删除后将从所有页面移除。",
                        action: () => {
                          deletePost(selected.id);
                          setSelected(null);
                          setNotice("已删除这条闲置。");
                        },
                      });
                    }}
                  >
                    删除
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                asChild
                className="h-12 w-full rounded-[16px]"
              >
                <Link href={`/messages?mode=chat&type=dm&user=${selected.sellerId}`}>
                  联系卖家
                </Link>
              </Button>
            );
          })() : null
        }
      >
        {selected ? (
          <div className="grid gap-4">
            <div className={cn("flex aspect-[4/3] items-center justify-center rounded-[14px]", neutralCover)}>
              <PackageCheck className="size-9 text-primary" />
            </div>
            <MarketPricing
              pricing={buildMarketPricing(selected.price, selected.originalPrice)}
              className="rounded-[14px] bg-primary/8 px-3 py-2.5"
            />
            <div className="grid grid-cols-2 gap-2">
              <Badge variant="secondary" className="justify-center rounded-full">{selected.condition}</Badge>
              <Badge variant="secondary" className="justify-center rounded-full">{selected.category}</Badge>
            </div>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin className="size-4" />
              {selected.location}
            </div>
            <p className="text-sm leading-6 text-foreground/82">{selected.description}</p>
            <div className="flex flex-wrap gap-2">
              {selected.tags.map((tag) => <Badge key={tag} variant="secondary">#{tag}</Badge>)}
            </div>
            <div className="flex items-center gap-2 rounded-[14px] bg-secondary/35 px-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate">卖家：{selected.sellerName}</span><FunctionIdentityMark userId={selected.sellerId} /></div>
            <SafetyNote>{selected.safetyTip}</SafetyNote>
          </div>
        ) : null}
      </MockSheet>

      <MockDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        variant="confirm"
        onClose={() => setConfirm(null)}
        actions={(
          <>
          <Button type="button" size="sm" variant="ghost" onClick={() => setConfirm(null)}>取消</Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            确认
          </Button>
          </>
        )}
      />

      <MockDialog
        open={Boolean(reviewTarget)}
        title="为这次交易评价"
        description={reviewTarget ? `评价与 ${reviewTarget.sellerName} 的交易` : undefined}
        variant="confirm"
        onClose={() => {
          setReviewTarget(null);
          setReviewRating(5);
          setReviewComment("");
        }}
        actions={reviewTarget ? (
          <>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                confirmMarketPurchase(reviewTarget.productId);
                setNotice("已确认收货。");
                setReviewTarget(null);
                setReviewRating(5);
                setReviewComment("");
              }}
            >
              跳过
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                confirmMarketPurchase(reviewTarget.productId);
                submitMarketReview(reviewTarget.productId, reviewRating, reviewComment || undefined);
                setNotice("已确认收货并提交评价。");
                setReviewTarget(null);
                setReviewRating(5);
                setReviewComment("");
              }}
            >
              提交评价
            </Button>
          </>
        ) : null}
      >
        {reviewTarget ? (
          <div className="grid gap-4">
            <div className="flex items-center justify-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  className="p-1"
                  onClick={() => setReviewRating(star)}
                >
                  <Star
                    className={cn(
                      "size-8",
                      star <= reviewRating ? "fill-primary text-primary" : "text-muted-foreground",
                    )}
                  />
                </button>
              ))}
            </div>
            <Input
              placeholder="简短评价（可选，50字以内）"
              value={reviewComment}
              maxLength={50}
              onChange={(e) => setReviewComment(e.target.value)}
            />
          </div>
        ) : null}
      </MockDialog>
    </section>
  );
}

function ErrandModule() {
  const { state, acceptErrandTask, updateErrandStatus, deletePost, createOrOpenConversation } = useMockStore();
  const router = useRouter();
  const [status, setStatus] = useState("待接单");
  const [discoveryFilter, setDiscoveryFilter] = useState<CampusRealLifeDiscoveryFilter>({});
  const [selected, setSelected] = useState<ErrandTask | null>(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void } | null>(null);
  const tasks = useMemo(() => localErrandTasks(state), [state]);

  const taskStatus = (task: ErrandTask) =>
    isExpired(task.expiresAt)
      ? "已过期"
      : (state.functionInteractions.errandStatusById[task.id] as ErrandTask["status"] | undefined) ??
        (state.functionInteractions.acceptedErrandIds.includes(task.id) ? "进行中" : task.status);
  const isOwnTask = (task: ErrandTask) => task.publisherId === state.profile.id;
  const isAcceptedByMe = (task: ErrandTask) => state.functionInteractions.acceptedErrandIds.includes(task.id);
  const filtered = tasks.filter((task) =>
    (!discoveryFilter.category || task.type === discoveryFilter.category) &&
    (!discoveryFilter.urgency || task.urgency === discoveryFilter.urgency) &&
    (status === "全部" || taskStatus(task) === status),
  );

  const getAcceptorName = (task: ErrandTask) => {
    // For mock data, show a generic acceptor name
    if (isAcceptedByMe(task)) return "你";
    return "热心同学";
  };

  const getAcceptorInitials = (task: ErrandTask) => {
    if (isAcceptedByMe(task)) {
      return state.profile.initials ?? "我";
    }
    return "热";
  };

  return (
    <section className="grid gap-4">
      <ModuleIntro title="即时任务大厅" description="取快递、带饭、打印和排队互助，只展示文本意向。" href={publishHref("errand", "/circles/errand")} action="发布需求" />
      <CampusRealLifeDiscoveryFilters type="errand" value={discoveryFilter} onChange={setDiscoveryFilter} />
      <MiniTabs items={errandStatuses} value={status} onChange={setStatus} />
      {filtered.length > 0 ? (
        <div className="grid gap-3">
          {filtered.map((task) => {
            const currentStatus = taskStatus(task);
            const isTerminal = currentStatus === "已完成" || currentStatus === "已取消" || currentStatus === "已过期";
            return (
              <Link
                key={task.id}
                href={featureItemHref(task.id)}
                className={cn(
                  "tap-feedback rounded-[14px] border border-border/40 bg-card p-3.5 text-left shadow-cardA transition",
                  isTerminal && "opacity-60",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">{task.type}</Badge>
                      <Badge variant={task.urgency === "很急" ? "destructive" : task.urgency === "较急" ? "outline" : "secondary"}>
                        {task.urgency}
                      </Badge>
                      {currentStatus === "进行中" ? (
                        <Badge variant="default" className="gap-1">
                          <UserCheck className="size-3" />
                          进行中
                        </Badge>
                      ) : null}
                      {currentStatus === "已完成" ? (
                        <Badge variant="secondary" className="gap-1">
                          <CheckCircle2 className="size-3" />
                          已完成
                        </Badge>
                      ) : null}
                      {currentStatus === "已取消" ? (
                        <Badge variant="outline" className="gap-1">
                          <XCircle className="size-3" />
                          已取消
                        </Badge>
                      ) : null}
                    </div>
                    <h3 className={cn("mt-3 line-clamp-2 text-base font-black", isTerminal && "text-muted-foreground")}>{task.title}</h3>
                  </div>
                  <span className={cn("shrink-0 text-lg font-black", isTerminal ? "text-muted-foreground" : "text-primary")}>{task.reward}</span>
                </div>
                <div className="mt-3 grid gap-1 text-sm text-muted-foreground">
                  <span className="truncate">{task.from} → {task.to}</span>
                  <div className="flex items-center gap-2">
                    <Clock className="size-3.5 shrink-0" />
                    <span className="truncate">{task.deadline} · {task.publisher}</span>
                  </div>
                  {isAcceptedByMe(task) && currentStatus === "进行中" ? (
                    <span className="font-semibold text-primary">发起人已接受你的响应</span>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <EmptyState onReset={() => { setDiscoveryFilter({}); setStatus("全部"); }} />
      )}
      {notice ? <p className="rounded-[12px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}
      <MockSheet
        open={Boolean(selected)}
        title={selected?.title ?? ""}
        description={selected ? `${selected.publisher} · ${selected.type}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            isOwnTask(selected) ? (
              // Publisher view
              <div className="grid gap-2">
                {taskStatus(selected) === "待接单" ? (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <Button asChild variant="outline" className="h-12 rounded-[16px]">
                        <Link
                          href={`/creator-center/content/${selected.id}/edit?from=${encodeURIComponent("/circles/errand")}`}
                          onClick={() => setSelected(null)}
                        >
                          编辑
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        className="h-12 rounded-[16px]"
                        onClick={() =>
                          setConfirm({
                            title: "取消任务",
                            description: "取消后这条任务不会继续出现在待接单列表。",
                            action: () => {
                              updateErrandStatus(selected.id, "已取消");
                              setNotice("任务已取消。");
                              setSelected(null);
                            },
                          })
                        }
                      >
                        取消任务
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 w-full rounded-[16px] text-destructive"
                      onClick={() =>
                        setConfirm({
                          title: "删除任务",
                          description: "删除后将从所有公开页面移除，此操作暂时无法恢复。",
                          action: () => {
                            deletePost(selected.id);
                            setNotice("已删除这条任务。");
                            setSelected(null);
                          },
                        })
                      }
                    >
                      删除
                    </Button>
                  </>
                ) : taskStatus(selected) === "进行中" ? (
                  <>
                    <Button
                      type="button"
                      className="h-12 w-full rounded-[16px]"
                      onClick={() =>
                        setConfirm({
                          title: "标记完成",
                          description: "确认这条跑腿任务已经完成？",
                          action: () => {
                            updateErrandStatus(selected.id, "已完成");
                            setNotice("任务已标记完成。");
                            setSelected(null);
                          },
                        })
                      }
                    >
                      <CheckCircle2 className="mr-2 size-4" />
                      标记完成
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-full rounded-[16px]"
                      onClick={() => {
                        const acceptorId = state.functionInteractions.acceptedErrandIds.includes(selected.id) ? "u-chen" : "u-wu";
                        createOrOpenConversation(acceptorId);
                        router.push(`/messages?mode=chat&type=dm&user=${acceptorId}`);
                      }}
                    >
                      联系接单者
                    </Button>
                  </>
                ) : (
                  // 已完成 or 已取消
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full rounded-[16px] text-destructive"
                    onClick={() =>
                      setConfirm({
                        title: "删除任务",
                        description: "删除后将从所有公开页面移除，此操作暂时无法恢复。",
                        action: () => {
                          deletePost(selected.id);
                          setNotice("已删除这条任务。");
                          setSelected(null);
                        },
                      })
                    }
                  >
                    删除
                  </Button>
                )}
              </div>
            ) : (
              // Non-publisher view
              <div className="grid gap-2">
                {taskStatus(selected) === "待接单" && !isAcceptedByMe(selected) ? (
                  <>
                    <Button
                      type="button"
                      className="h-12 w-full rounded-[16px]"
                      onClick={() =>
                        setConfirm({
                          title: "响应这条需求",
                          description: "提交后会等待发起人确认；对方接受前不会开放聊天。",
                          action: () => {
                            acceptErrandTask(selected.id);
                            setNotice("响应已提交，正在等待发起人确认。");
                            setSelected(null);
                          },
                        })
                      }
                    >
                      响应这条需求
                    </Button>
                  </>
                ) : taskStatus(selected) === "进行中" && isAcceptedByMe(selected) ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-full rounded-[16px]"
                    onClick={() => {
                      createOrOpenConversation(selected.publisherId ?? "u-lin");
                      router.push(`/messages?mode=chat&type=dm&user=${selected.publisherId ?? "u-lin"}`);
                    }}
                  >
                    联系发布者
                  </Button>
                ) : taskStatus(selected) === "进行中" ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-12 w-full rounded-[16px]"
                    disabled
                  >
                    已被接单
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-12 w-full rounded-[16px]"
                    disabled
                  >
                    {taskStatus(selected) === "已完成" ? "已完成" : taskStatus(selected) === "已取消" ? "已取消" : "暂不可接单"}
                  </Button>
                )}
              </div>
            )
          ) : null
        }
      >
        {selected ? (
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-2">
              <Badge className="justify-center rounded-full text-base">{selected.reward}</Badge>
              <Badge variant="secondary" className="justify-center rounded-full">{taskStatus(selected)}</Badge>
              <Badge variant="outline" className="justify-center rounded-full">
                <Clock className="mr-1 size-3" />
                {selected.deadline}
              </Badge>
              <Badge
                variant={selected.urgency === "很急" ? "destructive" : selected.urgency === "较急" ? "outline" : "secondary"}
                className="justify-center rounded-full"
              >
                {selected.urgency}
              </Badge>
            </div>
            <div className="rounded-[14px] bg-secondary/40 p-3 text-sm leading-6">
              <p><MapPin className="mr-1 inline size-4 text-primary" />{selected.from} → {selected.to}</p>
              <p className="mt-2 text-muted-foreground">{selected.description}</p>
            </div>
            {(taskStatus(selected) === "进行中" || taskStatus(selected) === "已完成") && !isOwnTask(selected) ? (
              <div className="flex items-center gap-3 rounded-[14px] bg-primary/5 p-3">
                <ProfileAvatarLink
                  profileId={selected.publisherId ?? "u-lin"}
                  initials={getAcceptorInitials(selected)}
                  name={getAcceptorName(selected)}
                  className="size-10 bg-primary/20 text-sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{getAcceptorName(selected)}</p>
                  <p className="text-xs text-muted-foreground">{taskStatus(selected) === "已完成" ? "已完成任务" : "正在执行中"}</p>
                </div>
                <Badge variant={taskStatus(selected) === "已完成" ? "secondary" : "default"}>
                  {taskStatus(selected)}
                </Badge>
              </div>
            ) : null}
            <SafetyNote>{selected.safetyTip}</SafetyNote>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        variant="confirm"
        onClose={() => setConfirm(null)}
        actions={(
          <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setConfirm(null)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            确认
          </Button>
          </>
        )}
      />

    </section>
  );
}

function SkillsModule() {
  const { state, reserveSkillService, cancelSkillReservation, updateFunctionPostStatus, deletePost } = useMockStore();
  const [category, setCategory] = useState("全部");
  const [selected, setSelected] = useState<SkillService | null>(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void } | null>(null);
  const services = useMemo(
    () => localSkillServices(state).filter((service) => !isUserBlocked(state, service.providerId)),
    [state],
  );
  const filtered = services.filter((service) => category === "全部" || service.type === category);
  const isOwnService = (service: SkillService) => service.providerId === state.profile.id;
  const isReserved = (service: SkillService) => state.functionInteractions.reservedSkillIds.includes(service.id);
  const getServiceStatus = (service: SkillService): string => {
    const localItem = state.functionPosts.find((p) => p.detailId === service.id);
    if (localItem) {
      const status = getFunctionPostStatus(state, localItem);
      return status;
    }
    return "active";
  };

  return (
    <section className="grid gap-4">
      <ModuleIntro title="同校技能服务" description="同学之间的技能展示和咨询入口，不做真实交易。" href={publishHref("skills", "/circles/skills")} action="发布服务" />
      <MiniTabs items={skillTypes} value={category} onChange={setCategory} />
      <SafetyNote>价格仅供双方沟通参考，平台不提供支付、担保或赔付，请勿提前转账。</SafetyNote>
      {filtered.length > 0 ? (
        <div className="grid gap-3">
          {filtered.map((service) => {
            const status = getServiceStatus(service);
            const isPaused = status === "暂停接单";
            const isClosed = status === "已关闭";
            const reserved = isReserved(service);
            return (
              <article
                key={service.id}
                className={cn(
                  "relative rounded-[14px] border border-border/40 bg-card p-4 text-left shadow-cardA",
                  (isPaused || isClosed) && "opacity-70",
                )}
              >
                <Link
                  href={featureItemHref(service.id)}
                  aria-label={`查看技能服务：${service.title}`}
                  className="tap-feedback absolute inset-0 z-0 rounded-[14px]"
                />
                <div className="pointer-events-none relative z-10 flex min-w-0 gap-3">
                  <ProfileAvatarLink
                    profileId={service.providerId}
                    profileHref={service.profileHref}
                    initials={service.providerInitials}
                    name={service.providerName}
                    className="pointer-events-auto size-12 bg-secondary text-sm text-primary"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="truncate text-base font-black">{service.title}</h3>
                      <span className="shrink-0 text-sm font-black text-primary">{service.price}</span>
                    </div>
                    <div className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                      <Link
                        href={service.profileHref ?? getProfileHref(service.providerId)}
                        className="tap-feedback pointer-events-auto relative z-20 truncate rounded-md font-medium hover:text-primary"
                      >
                        {service.providerName}
                      </Link>
                      <span className="shrink-0">· {service.availableTime}</span>
                      <span className="pointer-events-auto relative z-20">
                        <FunctionIdentityMark userId={service.providerId} />
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">评分 {service.rating} · {service.praiseCount} 个好评</span>
                      {isPaused ? <Badge variant="secondary" className="text-xs">暂停接单</Badge> : null}
                      {isClosed ? <Badge variant="outline" className="text-xs">已关闭</Badge> : null}
                      {reserved ? <Badge className="text-xs">已预约</Badge> : null}
                    </div>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge variant="secondary" className="text-xs">{service.type}</Badge>
                  {service.tags.slice(0, 2).map((tag) => <Badge key={tag} variant="outline" className="text-xs">#{tag}</Badge>)}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState onReset={() => setCategory("全部")} />
      )}
      {notice ? <p className="rounded-[12px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}
      <MockSheet
        open={Boolean(selected)}
        title={selected?.title ?? ""}
        description={selected ? `${selected.providerName} · ${selected.type}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (() => {
            const own = isOwnService(selected);
            const reserved = isReserved(selected);
            const status = getServiceStatus(selected);
            const isActive = status === "active";
            const isPaused = status === "暂停接单";
            const isClosed = status === "已关闭";

            if (own) {
              return (
                <div className="grid gap-2">
                  <div className="grid grid-cols-2 gap-2">
                    <Button asChild variant="outline" className="h-12 rounded-[16px]">
                      <Link
                        href={`/creator-center/content/${selected.id}/edit?from=${encodeURIComponent("/circles/skills")}`}
                        onClick={() => setSelected(null)}
                      >
                        编辑
                      </Link>
                    </Button>
                    {isActive ? (
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-12 rounded-[16px]"
                        onClick={() => {
                          setConfirm({
                            title: "暂停接单",
                            description: "暂停后其他同学将无法预约你的服务。",
                            action: () => {
                              updateFunctionPostStatus(selected.id, "暂停接单");
                              setNotice("已暂停接单。");
                              setSelected(null);
                            },
                          });
                        }}
                      >
                        暂停接单
                      </Button>
                    ) : isPaused ? (
                      <Button
                        type="button"
                        className="h-12 rounded-[16px]"
                        onClick={() => {
                          updateFunctionPostStatus(selected.id, "active");
                          setNotice("已恢复接单。");
                          setSelected(null);
                        }}
                      >
                        恢复接单
                      </Button>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {!isClosed ? (
                      <Button
                        type="button"
                        variant="destructive"
                        className="h-12 rounded-[16px]"
                        onClick={() => {
                          setConfirm({
                            title: "关闭服务",
                            description: "关闭后其他同学将不会在活跃列表看到它，但你仍可在内容管理查看。",
                            action: () => {
                              updateFunctionPostStatus(selected.id, "已关闭");
                              setNotice("已关闭这条服务。");
                              setSelected(null);
                            },
                          });
                        }}
                      >
                        关闭
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      className={cn("h-12 rounded-[16px] text-destructive", isClosed && "col-span-2")}
                      onClick={() => {
                        setConfirm({
                          title: "删除服务",
                          description: "删除后将从所有公开页面移除，此操作暂时无法恢复。",
                          action: () => {
                            deletePost(selected.id);
                            setNotice("已删除这条服务。");
                            setSelected(null);
                          },
                        });
                      }}
                    >
                      删除
                    </Button>
                  </div>
                </div>
              );
            }

            if (reserved) {
              return (
                <div className="grid gap-2">
                  <div className="rounded-[14px] bg-primary/10 p-3 text-center text-sm font-semibold text-primary">
                    已预约，等待服务者确认
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 rounded-[16px]"
                      onClick={() => {
                        setConfirm({
                          title: "取消预约",
                          description: "确认取消对这项服务的预约？",
                          action: () => {
                            cancelSkillReservation(selected.id);
                            setNotice("已取消预约。");
                          },
                        });
                      }}
                    >
                      取消预约
                    </Button>
                    <Button asChild className="h-12 rounded-[16px]">
                      <Link href={`/messages?mode=chat&type=dm&user=${selected.providerId}`}>私信咨询</Link>
                    </Button>
                  </div>
                </div>
              );
            }

            return (
              <div className="grid gap-2">
                <Button
                  type="button"
                  className="h-12 w-full rounded-[16px]"
                  disabled={!isActive}
                  onClick={() => {
                    setConfirm({
                      title: "预约咨询",
                      description: `确认预约「${selected.title}」？预约后可在消息中继续沟通。`,
                      action: () => {
                        reserveSkillService(selected.id);
                        setNotice("已预约，等待服务者确认。");
                      },
                    });
                  }}
                >
                  {isActive ? "预约咨询" : isPaused ? "暂停中" : "暂不可约"}
                </Button>
                <Button asChild variant="outline" className="h-12 w-full rounded-[16px]">
                  <Link href={`/messages?mode=chat&type=dm&user=${selected.providerId}`}>私信咨询</Link>
                </Button>
              </div>
            );
          })() : null
        }
      >
        {selected ? (
          <div className="grid gap-4">
            <div className="flex items-center gap-3 rounded-[14px] bg-secondary/40 p-3">
              <ProfileAvatarLink profileId={selected.providerId} profileHref={selected.profileHref} initials={selected.providerInitials} name={selected.providerName} className="size-12 bg-card text-sm" />
              <div className="min-w-0 flex-1">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Link href={selected.profileHref ?? getProfileHref(selected.providerId)} className="tap-feedback truncate rounded-md font-black hover:text-primary">{selected.providerName}</Link>
                  <FunctionIdentityMark userId={selected.providerId} />
                </div>
                <p className="text-sm text-muted-foreground">评分 {selected.rating} · {selected.praiseCount} 个好评</p>
              </div>
              <Badge variant="secondary">{selected.type}</Badge>
            </div>
            <div className="rounded-[14px] bg-primary/10 p-4 text-center">
              <p className="text-2xl font-black text-primary">{selected.price}</p>
              <p className="mt-1 text-sm text-muted-foreground">可约时间：{selected.availableTime}</p>
            </div>
            <p className="text-sm leading-6 text-foreground/82">{selected.intro}</p>
            <div className="flex flex-wrap gap-2">
              {selected.tags.map((tag) => <Badge key={tag} variant="secondary">#{tag}</Badge>)}
            </div>
            <SafetyNote>{selected.note}</SafetyNote>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        variant="confirm"
        onClose={() => setConfirm(null)}
        actions={(
          <>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirm(null)}>取消</Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            确认
          </Button>
          </>
        )}
      />

    </section>
  );
}

function BuddyModule() {
  const router = useRouter();
  const { state, joinBuddyMatch, leaveBuddyMatch, createOrOpenConversation, createOrOpenBuddyConversation, updateFunctionPostStatus, deletePost } = useMockStore();
  const [discoveryFilter, setDiscoveryFilter] = useState<CampusRealLifeDiscoveryFilter>({ window: "recruiting" });
  const [selected, setSelected] = useState<BuddyMatch | null>(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void } | null>(null);
  const matches = useMemo(() => localBuddyMatches(state), [state]);
  const rawBuddyById = useMemo(
    () => new Map(getFunctionPosts(state, "buddy").map((item) => [item.detailId, item])),
    [state],
  );
  const filtered = matches.filter((item) => {
    const expired = isExpired(item.expiresAt) || item.status === "已过期";
    if (expired) return false;
    const raw = rawBuddyById.get(item.id);
    return matchesCampusRealLifeDiscovery({
      type: "buddy",
      featureData: raw?.functionData ?? {
        buddyType: item.type,
        startsAt: item.time,
        expiresAt: item.expiresAt,
        status: item.status,
      },
      filter: discoveryFilter,
    });
  });
  const joinedCount = (item: BuddyMatch) => Math.min(item.currentPeople + (state.functionInteractions.joinedBuddyIds.includes(item.id) ? 1 : 0), item.targetPeople);
  const contactLabel = () => "查看小队聊天";
  const isOwnBuddy = (item: BuddyMatch) => item.initiatorId === state.profile.id;
  const isJoined = (item: BuddyMatch) => state.functionInteractions.joinedBuddyIds.includes(item.id);
  const isFull = (item: BuddyMatch) => joinedCount(item) >= item.targetPeople;
  const getBuddyStatus = (item: BuddyMatch): string => {
    const override = state.functionInteractions.buddyStatusById[item.id];
    if (override) return override;
    if (item.status === "已关闭") return "已关闭";
    if (isExpired(item.expiresAt) || item.status === "已过期") return "已过期";
    if (isFull(item)) return "已满员";
    return "招募中";
  };
  const openBuddyChat = (item: BuddyMatch) => {
    const workflow = state.workflows.find((entry) =>
      entry.entityType === "buddy" &&
      entry.entityId === item.id &&
      entry.participantId === state.profile.id &&
      entry.stage === "joined",
    );
    if (workflow?.conversationId) {
      router.push(`/messages?mode=chat&conversation=${workflow.conversationId}`);
      return;
    }
    createOrOpenBuddyConversation(item.id, item.title);
    router.push(`/messages?mode=chat&type=group&circle=buddy-${item.id}`);
  };

  function BuddyStatusBadge({ item }: { item: BuddyMatch }) {
    const status = getBuddyStatus(item);
    if (status === "已满员") {
      return <Badge variant="secondary" className="shrink-0 bg-orange-100 text-orange-700">已满员</Badge>;
    }
    if (status === "已关闭" || status === "已过期") {
      return <Badge variant="secondary" className="shrink-0">已结束</Badge>;
    }
    return <Badge variant="secondary" className="shrink-0 bg-primary/12 text-primary">招募中</Badge>;
  }

  function MemberList({ item }: { item: BuddyMatch }) {
    const joined = isJoined(item);
    const publisher = profiles.find((p) => p.id === item.initiatorId);
    const count = joinedCount(item);

    return (
      <div className="rounded-[14px] bg-secondary/40 p-3">
        <p className="mb-2 text-xs font-semibold text-muted-foreground">成员 ({count}/{item.targetPeople})</p>
        <div className="flex flex-wrap gap-2">
          {publisher ? (
            <div className="flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-1">
              <span className="flex size-5 items-center justify-center rounded-full bg-primary/20 text-[10px] font-bold text-primary">{publisher.initials}</span>
              <span className="text-xs font-medium">{publisher.nickname}</span>
              <span className="text-[10px] text-muted-foreground">发起人</span>
            </div>
          ) : null}
          {Array.from({ length: Math.max(0, count - 1) }).map((_, i) => (
            <div key={i} className="flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-1">
              <span className="flex size-5 items-center justify-center rounded-full bg-muted text-[10px] font-bold">参</span>
              <span className="text-xs font-medium">参与者 {i + 1}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <section className="grid gap-4">
      <ModuleIntro title="组队约伴" description="饭搭子、自习、运动和游戏开黑，先站内沟通再线下见面。" href={publishHref("buddy", "/circles/buddy")} action="发布搭子" />
      <CampusRealLifeDiscoveryFilters type="buddy" value={discoveryFilter} onChange={setDiscoveryFilter} />
      {filtered.length > 0 ? (
        <div className="grid gap-3">
          {filtered.map((item) => (
            <Link key={item.id} href={featureItemHref(item.id)} className="tap-feedback rounded-[14px] border border-border/40 bg-card p-4 text-left shadow-cardA">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary">{item.type}</Badge>
                    <BuddyStatusBadge item={item} />
                  </div>
                  <h3 className="mt-3 line-clamp-2 text-base font-black">{item.title}</h3>
                </div>
                <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1 text-sm font-black text-primary">
                  {joinedCount(item)}/{item.targetPeople}
                </span>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{item.time} · {item.location}</p>
              <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{item.preference}</p>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState onReset={() => setDiscoveryFilter({ window: "recruiting" })} />
      )}
      {notice ? <p className="rounded-[12px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}
      <MockSheet
        open={Boolean(selected)}
        title={selected?.title ?? ""}
        description={selected ? `${selected.initiator} · ${selected.type}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            (() => {
              const joined = state.functionInteractions.joinedBuddyIds.includes(selected.id);
              const expired = isExpired(selected.expiresAt) || selected.status === "已过期";
              const full = !joined && joinedCount(selected) >= selected.targetPeople;
              const isOwn = isOwnBuddy(selected);

              if (isOwn) {
                const status = getBuddyStatus(selected);
                const isClosed = status === "已关闭";
                return (
                  <div className="grid gap-2">
                    <div className="grid grid-cols-2 gap-2">
                      <Button asChild variant="outline" className="h-12 rounded-[16px]">
                        <Link
                          href={`/creator-center/content/${selected.id}/edit?from=${encodeURIComponent("/circles/buddy")}`}
                          onClick={() => setSelected(null)}
                        >
                          编辑
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="h-12 rounded-[16px]"
                        disabled={isClosed}
                        onClick={() => {
                          setConfirm({
                            title: "关闭招募",
                            description: "关闭后其他同学将不会在活跃列表看到它，但你仍可在内容管理查看。",
                            action: () => {
                              updateFunctionPostStatus(selected.id, "已关闭");
                              setNotice("已关闭这条招募。");
                              setSelected(null);
                            },
                          });
                        }}
                      >
                        关闭招募
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-12 w-full rounded-[16px] text-destructive"
                      onClick={() => {
                        setConfirm({
                          title: "删除招募",
                          description: "删除后将从所有公开页面移除，此操作暂时无法恢复。",
                          action: () => {
                            deletePost(selected.id);
                            setNotice("已删除这条招募。");
                            setSelected(null);
                          },
                        });
                      }}
                    >
                      删除
                    </Button>
                  </div>
                );
              }

              return (
                <div className="grid gap-2">
                  <Button
                    type="button"
                    className="h-12 w-full rounded-[16px]"
                    variant={joined ? "secondary" : "default"}
                    disabled={!joined && (full || expired)}
                    onClick={() => {
                      if (joined) {
                        setConfirm({
                          title: "退出搭子",
                          description: "确认退出这个搭子？退出后人数会恢复。",
                          action: () => {
                            leaveBuddyMatch(selected.id);
                            setNotice("已退出这个搭子。");
                            setSelected(null);
                          },
                        });
                        return;
                      }

                      setConfirm({
                        title: "申请加入搭子",
                        description: `确认申请加入「${selected.title}」？发起人接受后才会进入本次搭子的小队聊天。`,
                        action: () => {
                          joinBuddyMatch(selected.id);
                          setNotice("申请已提交，正在等待发起人确认。");
                          setSelected(null);
                        },
                      });
                    }}
                  >
                    {joined ? "退出搭子" : expired ? "已过期" : full ? "已满员" : "申请加入"}
                  </Button>
                  {joined ? (
                    <Button type="button" variant="outline" className="h-12 w-full rounded-[16px]" onClick={() => openBuddyChat(selected)}>
                      {contactLabel()}
                    </Button>
                  ) : null}
                </div>
              );
            })()
          ) : null
        }
      >
        {selected ? (
          <div className="grid gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{selected.type}</Badge>
                <BuddyStatusBadge item={selected} />
              </div>
              <span className="text-sm font-bold text-primary">{joinedCount(selected)}/{selected.targetPeople} 人</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Badge variant="secondary" className="justify-center rounded-full">{selected.time}</Badge>
              <Badge variant="outline" className="justify-center rounded-full">{selected.location}</Badge>
              <Badge variant="outline" className="justify-center rounded-full">{selected.preference}</Badge>
              <Badge variant="outline" className="justify-center rounded-full">{getBuddyStatus(selected)}</Badge>
            </div>
            <p className="text-sm leading-6 text-foreground/82">{selected.description}</p>
            <MemberList item={selected} />
            <div className="flex flex-wrap gap-2">
              {selected.tags.map((tag) => <Badge key={tag} variant="secondary">#{tag}</Badge>)}
            </div>
            <SafetyNote>加入后会进入本次搭子的小队聊天，不是公开圈子群。不要公开手机号、宿舍号、身份证或精确住址。</SafetyNote>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        variant="confirm"
        onClose={() => setConfirm(null)}
        actions={(
          <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setConfirm(null)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            确认
          </Button>
          </>
        )}
      />

    </section>
  );
}

function LostFoundModule() {
  const { state, updateLostFoundStatus, deletePost } = useMockStore();
  const [kind, setKind] = useState("全部");
  const [selected, setSelected] = useState<LostFoundEntry | null>(null);
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<{ title: string; description: string; action: () => void } | null>(null);
  const [thankMessage, setThankMessage] = useState("");
  const entries = useMemo(
    () =>
      localLostFoundEntries(state).filter(
        (entry) => !entry.publisherId || !isUserBlocked(state, entry.publisherId),
      ),
    [state],
  );
  const entryStatus = (entry: LostFoundEntry) =>
    isExpired(entry.expiresAt)
      ? "已过期"
      : (state.functionInteractions.lostFoundStatusById[entry.id] as LostFoundEntry["status"] | undefined) ??
        (state.functionInteractions.resolvedLostIds.includes(entry.id)
          ? entry.kind === "捡到" ? "已认领" : "已归还"
          : entry.status);
  const isActiveEntry = (entry: LostFoundEntry) => entryStatus(entry) === "寻找中" || entryStatus(entry) === "待认领" || entryStatus(entry) === "认领中";
  const isOwnEntry = (entry: LostFoundEntry) => entry.publisherId === state.profile.id;

  const filtered = entries.filter((entry) => {
    const kindMatch = kind === "全部" || (kind === "我丢了" ? entry.kind === "丢失" : entry.kind === "捡到");
    const st = entryStatus(entry);
    const isVisible = st === "寻找中" || st === "待认领" || st === "认领中" || st === "已归还";
    return kindMatch && isVisible;
  }).sort((a, b) => {
    const aResolved = entryStatus(a) === "已归还" ? 1 : 0;
    const bResolved = entryStatus(b) === "已归还" ? 1 : 0;
    return aResolved - bResolved;
  });

  return (
    <section className="grid gap-4">
      <ModuleIntro title="失物招领互助" description="发布丢失或拾到的信息，帮助同学找回物品。" href={publishHref("lost", "/circles/lost-found")} action="发布信息" />
      <MiniTabs items={lostFoundKinds} value={kind} onChange={setKind} />
      {filtered.length > 0 ? (
        <div className="grid gap-3">
          {filtered.map((entry) => (
            <Link key={entry.id} href={featureItemHref(entry.id)} className="tap-feedback flex min-w-0 gap-3 rounded-[14px] border border-border/40 bg-card p-3 text-left shadow-cardA">
              <span className={cn("flex size-16 shrink-0 items-center justify-center rounded-[14px]", neutralCover)}>
                <Search className="size-6 text-primary" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="truncate text-base font-black">{entry.itemName}</h3>
              <Badge variant={entry.kind === "丢失" ? "destructive" : "secondary"}>{entry.kind}</Badge>
                </div>
                <p className="mt-1 line-clamp-1 text-sm text-muted-foreground">{entry.feature}</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{entry.location} · {entry.time} · {entryStatus(entry)}</p>
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState onReset={() => { setKind("全部"); }} />
      )}
      {notice ? <p className="rounded-[12px] bg-primary/10 p-3 text-sm font-semibold text-primary">{notice}</p> : null}
      <MockSheet
        open={Boolean(selected)}
        title={selected?.itemName ?? ""}
        description={selected ? `${selected.kind} · ${selected.publisher}` : undefined}
        onClose={() => setSelected(null)}
        footer={
          selected ? (
            <div className="grid w-full gap-2">
              {isOwnEntry(selected) ? (
                <>
                  <Button asChild variant="outline" className="h-12 w-full rounded-[16px]">
                    <Link
                      href={`/creator-center/content/${selected.id}/edit?from=${encodeURIComponent("/circles/lost-found")}`}
                      onClick={() => setSelected(null)}
                    >
                      编辑信息
                    </Link>
                  </Button>
                  {entryStatus(selected) === "寻找中" || entryStatus(selected) === "待认领" ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-12 w-full rounded-[16px]"
                      onClick={() => {
                        setConfirm({
                          title: "标记认领中",
                          description: "已有人联系你确认，正在认领中。",
                          action: () => {
                            updateLostFoundStatus(selected.id, "认领中");
                            setNotice("已标记为认领中。");
                            setSelected(null);
                          },
                        });
                      }}
                    >
                      标记认领中
                    </Button>
                  ) : null}
                  {entryStatus(selected) !== "已归还" && entryStatus(selected) !== "已认领" && entryStatus(selected) !== "已关闭" && entryStatus(selected) !== "已过期" ? (
                    <Button
                      type="button"
                      className="h-12 w-full rounded-[16px]"
                      onClick={() => {
                        const nextStatus = selected.kind === "捡到" ? "已认领" : "已归还";
                        if (nextStatus === "已归还") {
                          setConfirm({
                            title: "标记已归还",
                            description: "确认后这条信息会标记为已归还。你可以写一句感谢语。",
                            action: () => {
                              updateLostFoundStatus(selected.id, nextStatus, thankMessage);
                              setNotice("已标记为已归还，感谢语已保存。");
                              setThankMessage("");
                              setSelected(null);
                            },
                          });
                        } else {
                          setConfirm({
                            title: `标记${nextStatus}`,
                            description: "确认状态后，这条信息会从活跃列表弱化展示。",
                            action: () => {
                              updateLostFoundStatus(selected.id, nextStatus);
                              setNotice(`已标记为${nextStatus}，内容将从活跃列表移出。`);
                              setSelected(null);
                            },
                          });
                        }
                      }}
                    >
                      {selected.kind === "捡到" ? "标记已认领" : "标记已归还"}
                    </Button>
                  ) : null}
                  {entryStatus(selected) !== "已关闭" ? (
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-12 w-full rounded-[16px]"
                      onClick={() =>
                        setConfirm({
                          title: "关闭信息",
                          description: "关闭后别人不会继续在活跃列表联系你。",
                          action: () => {
                            updateLostFoundStatus(selected.id, "已关闭");
                            setNotice("这条失物信息已关闭，别人不会继续在活跃列表看到。");
                            setSelected(null);
                          },
                        })
                      }
                    >
                      关闭信息
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-12 w-full rounded-[16px] text-destructive"
                    onClick={() =>
                      setConfirm({
                        title: "删除信息",
                        description: "删除后不可恢复，确认要删除这条失物招领信息吗？",
                        action: () => {
                          deletePost(selected.id);
                          setNotice("已删除这条失物招领信息。");
                          setSelected(null);
                        },
                      })
                    }
                  >
                    删除信息
                  </Button>
                </>
              ) : (
                <>
                  <Button asChild className="h-12 w-full rounded-[16px]">
                    <Link href={`/messages?mode=chat&type=dm&user=${selected.publisherId ?? "u-chen"}`}>
                      私信发布者
                    </Link>
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">
                    {selected.kind === "丢失"
                      ? "如果你捡到了或知道线索，请直接私信发布者确认。"
                      : "如果这可能是你的物品，请通过私信说明物品特征，不要公开隐私信息。"}
                  </p>
                </>
              )}
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="grid gap-3">
            <div className={cn("flex aspect-[4/3] items-center justify-center rounded-[14px]", neutralCover)}>
              <Search className="size-9 text-primary" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Badge className="justify-center rounded-full">{entryStatus(selected)}</Badge>
              <Badge variant="secondary" className="justify-center rounded-full">{selected.location}</Badge>
              <Badge variant="outline" className="justify-center rounded-full">{selected.time}</Badge>
              <Badge variant="outline" className="justify-center rounded-full">{selected.feature}</Badge>
            </div>
            <p className="text-sm leading-6 text-foreground/82">{selected.description}</p>
            {entryStatus(selected) === "已归还" && selected.thankMessage ? (
              <div className="rounded-[14px] bg-primary/8 p-3 text-sm leading-6 text-primary">
                感谢语：{selected.thankMessage}
              </div>
            ) : null}
            {isOwnEntry(selected) && isActiveEntry(selected) && selected.kind === "丢失" ? (
              <div className="grid gap-2">
                <p className="text-xs font-semibold text-muted-foreground">感谢语（可选，标记已归还时展示）</p>
                <Input
                  value={thankMessage}
                  className="h-11 rounded-[14px]"
                  placeholder="例如：谢谢这位同学帮我找回！"
                  onChange={(event) => setThankMessage(event.target.value)}
                  maxLength={100}
                />
              </div>
            ) : null}
            <SafetyNote>{selected.claimTip}</SafetyNote>
          </div>
        ) : null}
      </MockSheet>
      <MockDialog
        open={Boolean(confirm)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        variant="confirm"
        onClose={() => setConfirm(null)}
        actions={(
          <>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setConfirm(null)}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={() => {
              confirm?.action();
              setConfirm(null);
            }}
          >
            确认
          </Button>
          </>
        )}
      />

    </section>
  );
}

function TreeholeModule() {
  const { state } = useMockStore();
  const [mood, setMood] = useState("全部");
  const items = useMemo<HomeFeedItem[]>(
    () =>
      [
        ...getFunctionPosts(state, "treehole"),
        ...state.myPosts.filter((item) => item.featureType === "treehole" || item.sourceSlug === "treehole"),
        ...homeFeed.filter((item) => item.kind === "treehole"),
      ].map((item) => ({
        ...item,
        source: "树洞与吐槽",
        sourceSlug: "treehole",
        sourceType: "feature" as const,
        featureType: "treehole" as const,
        anonymous: true,
        authorName: "匿名同学",
        authorInitials: "匿",
        meta: item.meta || item.tags[0] || "匿名",
        summaryMeta: item.summaryMeta ?? `匿名 · ${item.tags[0] ?? "树洞"}`,
      })),
    [state],
  );
  const filtered = items.filter((item) => mood === "全部" || item.tags.includes(mood) || item.meta === mood || item.summaryMeta?.includes(mood));

  return (
    <section className="grid gap-4">
      <ModuleIntro title="匿名树洞" description="匿名版大厅帖子，适合正常吐槽、提问、记录和图片占位。" href={publishHref("treehole", "/circles/treehole")} action="发布树洞" />
      <MiniTabs items={treeholeMoods} value={mood} onChange={setMood} />
      <div className="flex gap-2 rounded-[14px] bg-destructive/8 p-3 text-xs leading-5 text-muted-foreground">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
        <span>树洞内容默认匿名发布。禁止隐私曝光、人身攻击、诈骗引流和违法违规内容。</span>
      </div>
      {filtered.length > 0 ? (
        <div className="grid gap-3">
          {filtered.map((item) => (
            <FeedCard key={item.id} item={item} layout="comfortable" />
          ))}
        </div>
      ) : (
        <EmptyState onReset={() => setMood("全部")} />
      )}
    </section>
  );
}

export function FunctionCircleModule({ circle }: { circle: Circle }) {
  if (circle.featureType === "market") return <MarketModule />;
  if (circle.featureType === "errand") return <ErrandModule />;
  if (circle.featureType === "skills") return <SkillsModule />;
  if (circle.featureType === "buddy") return <BuddyModule />;
  if (circle.featureType === "lost") return <LostFoundModule />;
  if (circle.featureType === "treehole") return <TreeholeModule />;

  return (
    <section className="rounded-[14px] border border-border/40 bg-card p-5 text-sm leading-6 text-muted-foreground shadow-cardA">
      这个功能圈暂时没有匹配的内容模块。
    </section>
  );
}
