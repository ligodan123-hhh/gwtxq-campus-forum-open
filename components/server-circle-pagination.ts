type PostPage<T> = { items: T[]; pinnedItems?: T[]; pinnedPostIds?: string[] };

export function mergeCirclePostPages<T extends { id: string }>(pages: PostPage<T>[]): T[] {
  const seen = new Set<string>();
  return [...(pages[0]?.pinnedItems ?? []), ...pages.flatMap(page => page.items)].filter(item => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function circlePinnedPostIds<T>(pages: PostPage<T>[]): string[] {
  return pages[0]?.pinnedPostIds ?? [];
}

export function mergeCircleMemberPages<T extends { userId: string }>(pages: { items: T[] }[]): T[] {
  const seen = new Set<string>();
  return pages.flatMap(page => page.items).filter(member => {
    if (seen.has(member.userId)) return false;
    seen.add(member.userId);
    return true;
  });
}

export function canReadCircleMembers(circle: { lifecycleStatus: string; viewer: { joined: boolean } }): boolean {
  return circle.lifecycleStatus === 'active' && circle.viewer.joined;
}

export function isCircleMemberAccessRevoked(status: number | undefined, previouslyRevoked = false): boolean {
  return previouslyRevoked || (status !== undefined && [401, 403, 404, 409].includes(status));
}

type MemberAccessSummary = { lifecycleStatus: string; viewer: { joined: boolean } };

class CircleMemberAccessGuard {
  revoked = false;
  recoveryAllowed = false;
  revocationVersion = 0;

  revoke(status: number | undefined) {
    if (!isCircleMemberAccessRevoked(status)) return;
    this.revoked = true;
    this.recoveryAllowed = false;
    this.revocationVersion++;
  }

  verifySummary(summary: MemberAccessSummary) {
    this.recoveryAllowed = canReadCircleMembers(summary);
    return this.recoveryAllowed;
  }

  acceptMembers() {
    if (this.revoked && !this.recoveryAllowed) return false;
    this.revoked = false;
    this.recoveryAllowed = false;
    return true;
  }
}

// QueryClient owns this denial state so changing tabs cannot reset access.
const memberAccessGuards = new WeakMap<object, Map<string, CircleMemberAccessGuard>>();

export function circleMemberAccessGuard(owner: object, slug: string) {
  let guards = memberAccessGuards.get(owner);
  if (!guards) { guards = new Map(); memberAccessGuards.set(owner, guards); }
  let guard = guards.get(slug);
  if (!guard) { guard = new CircleMemberAccessGuard(); guards.set(slug, guard); }
  return guard;
}
