"use client";

/**
 * 正式构建（APP_DATA_MODE=database）使用的空实现。
 *
 * 混合了「真实接口 / 本地模拟」两条分支的组件，只通过这里拿模拟数据。
 * 正式构建里这些函数恒返回 null，本地模拟仓库（mock-store / mock-data，
 * 约 180 KiB）因此不会再被打进每个页面的首屏 JS。
 * 本地 `pnpm dev`（模拟模式）由 next.config.mjs 的别名换成
 * `mock-bridge-mock.ts`，行为与改动前一致。
 */
import type {
  MockCampusNowBridge,
  MockInteractionSource,
  MockPostInteractions,
  MockShareBridge,
  MockUnreadBridge,
} from "@/hooks/mock-bridge-types";

export function useMockUnreadSummary(): MockUnreadBridge | null {
  return null;
}

export function useMockCampusNow(): MockCampusNowBridge | null {
  return null;
}

export function useMockShareBridge(): MockShareBridge | null {
  return null;
}

export function useMockPostInteractions(
  _source: MockInteractionSource | undefined,
): MockPostInteractions | null {
  return null;
}
