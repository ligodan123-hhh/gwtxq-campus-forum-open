"use client";

import { useId, type ComponentProps, type ReactNode } from "react";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type SharedProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "value" | "onChange" | "className"
> & {
  label: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  description?: ReactNode;
  wrapperClassName?: string;
  inputClassName?: string;
};

function FieldFrame({
  type,
  label,
  value,
  onValueChange,
  description,
  wrapperClassName,
  inputClassName,
  ...inputProps
}: SharedProps & { type: "date" | "datetime-local" }) {
  const generatedId = useId();
  const id = inputProps.id ?? generatedId;
  const descriptionId = `${id}-help`;
  const defaultDescription =
    type === "datetime-local"
      ? "按校园时间（北京时间，Asia/Shanghai）保存，不受当前设备时区影响。"
      : "按填写的自然日期保存，不做 UTC 换算，不会前后偏移一天。";

  return (
    <label className={cn("grid min-w-0 gap-2 text-sm font-semibold", wrapperClassName)}>
      <span className="flex flex-wrap items-center gap-1.5">
        <span>{label}</span>
        <span className="rounded-full bg-primary/8 px-2 py-0.5 text-[10px] font-semibold text-primary">
          {type === "datetime-local" ? "北京时间" : "日期"}
        </span>
      </span>
      <Input
        {...inputProps}
        id={id}
        type={type}
        value={value}
        aria-describedby={descriptionId}
        className={cn("min-h-11 min-w-0", inputClassName)}
        onChange={(event) => onValueChange(event.target.value)}
      />
      <span
        id={descriptionId}
        className="text-xs font-normal leading-5 text-muted-foreground"
      >
        {description ?? defaultDescription}
      </span>
    </label>
  );
}

export function CampusDateTimeField(props: SharedProps) {
  return <FieldFrame {...props} type="datetime-local" />;
}

export function CampusDateField(props: SharedProps) {
  return <FieldFrame {...props} type="date" />;
}
