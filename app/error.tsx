"use client";

import { useEffect } from "react";

import { RouteErrorView } from "@/components/route-error-view";

export default function Error({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <RouteErrorView retry={retry} />;
}
