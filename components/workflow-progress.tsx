import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

export function WorkflowProgress({ steps }: {
  steps: Array<{ label: string; state: "completed" | "current" | "upcoming" }>;
}) {
  return (
    <ol aria-label="任务流程" className="grid">
      {steps.map((step, index) => (
        <li key={step.label} aria-current={step.state === "current" ? "step" : undefined} className="relative flex min-h-16 gap-4 last:min-h-8">
          {index < steps.length - 1 ? (
            <span aria-hidden="true" className={cn("absolute bottom-0 left-[11px] top-8 w-0.5", step.state === "completed" ? "bg-primary" : "bg-border")} />
          ) : null}
          <span aria-hidden="true" className={cn(
            "relative mt-1 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
            step.state === "completed" ? "border-primary bg-primary text-primary-foreground" : step.state === "current" ? "border-primary bg-card" : "border-border bg-card",
          )}>
            {step.state === "completed" ? <Check className="size-3.5" /> : null}
          </span>
          <div className="min-w-0 pb-5">
            <p className={cn("text-sm font-bold leading-7", step.state === "upcoming" && "text-muted-foreground")}>{step.label}</p>
            {step.state === "current" ? <p className="text-xs leading-5 text-primary">当前阶段</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
