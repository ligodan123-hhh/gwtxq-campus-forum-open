import { withApi } from "@/lib/server/api-response";
import {
  isFeedbackCategory,
  isFeedbackPriority,
  isFeedbackStatus,
  adminListFeedback,
} from "@/lib/server/feedback";
import { requirePlatformCapability } from "@/lib/server/management-authorization";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return withApi(async () => {
    await requirePlatformCapability("feedback.read");
    const url = new URL(request.url);
    const categoryParam = url.searchParams.get("category");
    const statusParam = url.searchParams.get("status");
    const priorityParam = url.searchParams.get("priority");
    return adminListFeedback({
      page: Number(url.searchParams.get("page") ?? "1"),
      pageSize: Number(url.searchParams.get("pageSize") ?? "25"),
      query: url.searchParams.get("q"),
      category: isFeedbackCategory(categoryParam) ? categoryParam : null,
      status: isFeedbackStatus(statusParam) ? statusParam : null,
      priority: isFeedbackPriority(priorityParam) ? priorityParam : null,
    });
  });
}
