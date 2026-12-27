import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { workflowsApi } from "@/api/endpoints";
import { executeWorkflowRequest, mergePostWorkflows } from "@/lib/workflow-integrity";
import type { WorkflowActionName, WorkflowType } from "../../../lib/workflow-state-machine";
import type { WorkflowDetails } from "@/lib/workflow-integrity";

export function usePostWorkflows(postId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["workflows", "post", postId],
    queryFn: async () => {
      const [active, tasks] = await Promise.all([workflowsApi.activeForPost(postId), workflowsApi.list(postId)]);
      return mergePostWorkflows(postId, active, tasks.items);
    },
    enabled,
    staleTime: 0,
    refetchOnMount: "always",
  });
}

export function useWorkflowDetail(id: string | null) {
  return useQuery({
    queryKey: ["workflows", "detail", id],
    queryFn: () => workflowsApi.detail(id!),
    enabled: Boolean(id),
    staleTime: 0,
  });
}

export function useWorkflowMutation(postId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { type: WorkflowType; details: WorkflowDetails } | { id: string; action: WorkflowActionName; reason?: string }) =>
      executeWorkflowRequest(
        () => "id" in input ? workflowsApi.act(input.id, input.action, input.reason) : workflowsApi.create({ postId, ...input }),
        async () => {
          await Promise.all([
            ["workflows"], ["post", postId], ["feed"], ["circle-posts"], ["profile-posts"],
            ["me", "tasks"], ["me", "posts"], ["conversations"], ["notifications"], ["unread"],
          ].map(queryKey => client.invalidateQueries({ queryKey })));
        },
      ),
    retry: false,
  });
}

export function useRefreshPostWorkflows(postId: string) {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ["workflows", "post", postId] });
}
