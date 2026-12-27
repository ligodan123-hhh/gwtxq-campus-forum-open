import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";

import { tasksApi } from "@/api/endpoints";
import { requestPrivateTaskData } from "../../../lib/task-pagination";

export function useTaskCenter() {
  const client = useQueryClient();
  return useInfiniteQuery({
    queryKey: ["me", "tasks", "pages"] as const,
    queryFn: ({ pageParam, signal }) => requestPrivateTaskData(
      () => tasksApi.page(pageParam, signal),
      async () => {
        client.setQueryData(["me", "tasks", "pages"], { pages: [], pageParams: [] });
        const cancellation = Promise.all([
          client.cancelQueries({ queryKey: ["me", "tasks"], exact: true }),
          client.cancelQueries({ queryKey: ["workflows"] }),
        ]);
        client.setQueryData(["me", "tasks"], { items: [] });
        client.setQueriesData({ queryKey: ["workflows", "detail"] }, null);
        client.setQueriesData({ queryKey: ["workflows", "post"] }, []);
        await cancellation;
      },
    ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    staleTime: 30_000,
    retry: false,
  });
}
