import { apiRequest } from "@/lib/api-client";
import type { AppBootstrapViewModel } from "@/lib/app-bootstrap";

export const appBootstrapQueryKey = ["app", "bootstrap"] as const;

export function fetchAppBootstrap() {
  return apiRequest<AppBootstrapViewModel>("/api/app/bootstrap");
}
