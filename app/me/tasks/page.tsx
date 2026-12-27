import type { Metadata } from "next";

import { TaskCenterClient } from "@/components/task-center-client";
import { ServerTaskCenterClient } from "@/components/server-management-clients";
import { isDatabaseConfigured } from "@/lib/server/db/client";

export const metadata: Metadata = {
  title: "我的任务中心 - 校园同学圈",
};

export default function MeTasksPage() {
  return isDatabaseConfigured() ? <ServerTaskCenterClient /> : <TaskCenterClient />;
}
