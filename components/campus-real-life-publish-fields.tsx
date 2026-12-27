"use client";

import { CalendarClock, Gift, ShieldCheck, UsersRound } from "lucide-react";

import { CampusPlacePicker } from "@/components/campus-place-picker";
import { Input } from "@/components/ui/input";
import { CampusDateTimeField } from "@/components/ui/campus-date-field";
import {
  BUDDY_CATEGORIES,
  CAMPUS_HELP_CATEGORIES,
  CAMPUS_HELP_URGENCIES,
} from "@/lib/campus-real-life";
import {
  campusPresetLocalInput,
  type CampusTimeWindow,
} from "@/lib/campus-time";
import type { CampusPlaceViewModel } from "@/lib/campus-places";
import { cn } from "@/lib/utils";

type Props = {
  type: "errand" | "buddy";
  fields: Record<string, string>;
  campusPlaceId: string | null;
  campusPlaceLabel: string;
  onFieldsChange: (patch: Record<string, string>) => void;
  onPlaceChange: (place: CampusPlaceViewModel | null) => void;
  disabledFields?: readonly string[];
  changeNotice?: string;
};

function ChoiceRow({
  label,
  value,
  options,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            disabled={disabled}
            className={cn(
              "tap-feedback min-h-11 rounded-full border px-3.5 text-sm font-semibold",
              value === option
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-foreground/75",
              disabled && "cursor-not-allowed opacity-55",
            )}
            onClick={() => onChange(option)}
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function CampusRealLifePublishFields({
  type,
  fields,
  campusPlaceId,
  campusPlaceLabel,
  onFieldsChange,
  onPlaceChange,
  disabledFields = [],
  changeNotice,
}: Props) {
  const disabled = (field: string) => disabledFields.includes(field);
  if (type === "errand") {
    const rewardMode = fields.rewardMode || (fields.reward ? "note" : "free");
    return (
      <section className="theme-card grid gap-5 rounded-[22px] p-4" data-testid="campus-help-fields">
        <ChoiceRow
          label="需要哪类帮助"
          value={fields.helpType || CAMPUS_HELP_CATEGORIES[0]}
          options={CAMPUS_HELP_CATEGORIES}
          disabled={disabled("helpType")}
          onChange={(helpType) => onFieldsChange({ helpType })}
        />
        <CampusPlacePicker
          label="交接地点"
          required
          usage="help"
          selectedId={campusPlaceId}
          selectedLabel={campusPlaceLabel}
          onChange={onPlaceChange}
          disabled={disabled("campusPlaceId")}
        />
        <ChoiceRow
          label="希望多久内有人响应"
          value={fields.urgency || "今天"}
          options={CAMPUS_HELP_URGENCIES}
          disabled={disabled("urgency")}
          onChange={(urgency) => onFieldsChange({ urgency })}
        />
        <fieldset className="grid gap-2">
          <legend className="text-sm font-semibold">互助方式</legend>
          <div className="grid grid-cols-2 gap-2">
            {[
              { value: "free", label: "无偿互助" },
              { value: "note", label: "填写酬谢" },
            ].map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={rewardMode === option.value}
                disabled={disabled("reward")}
                className={cn(
                  "tap-feedback min-h-12 rounded-[14px] border px-3 text-sm font-semibold",
                  rewardMode === option.value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card",
                )}
                onClick={() =>
                  onFieldsChange({
                    rewardMode: option.value,
                    ...(option.value === "free" ? { reward: "" } : {}),
                  })
                }
              >
                {option.label}
              </button>
            ))}
          </div>
          {rewardMode === "note" ? (
            <label className="mt-1 grid gap-2 text-sm font-semibold">
              酬谢说明
              <Input
                value={fields.reward || ""}
                disabled={disabled("reward")}
                maxLength={80}
                placeholder="例如：请喝饮料；5 元线下自行约定"
                className="min-h-12 rounded-[14px]"
                onChange={(event) => onFieldsChange({ reward: event.target.value })}
              />
            </label>
          ) : null}
        </fieldset>
        <label className="grid gap-2 text-sm font-semibold">
          补充集合说明（可选）
          <Input
            value={fields.locationNote || ""}
            disabled={disabled("locationNote")}
            maxLength={80}
            placeholder="例如：一楼公共门口；不要填写宿舍房间号"
            className="min-h-12 rounded-[14px]"
            onChange={(event) => onFieldsChange({ locationNote: event.target.value })}
          />
        </label>
        <p className="flex gap-2 rounded-[14px] bg-secondary/45 p-3 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          酬谢只作双方线下沟通说明，平台不收款、不托管、不担保，也不提供赔付。
        </p>
      </section>
    );
  }

  const quickTimes: Array<{ key: CampusTimeWindow; label: string }> = [
    { key: "today", label: "今天" },
    { key: "tonight", label: "今晚" },
    { key: "tomorrow", label: "明天" },
    { key: "weekend", label: "本周末" },
  ];
  return (
    <section className="theme-card grid gap-5 rounded-[22px] p-4" data-testid="buddy-publish-fields">
        <ChoiceRow
        label="一起做什么"
        value={fields.buddyType || BUDDY_CATEGORIES[0]}
        options={BUDDY_CATEGORIES}
        disabled={disabled("buddyType")}
        onChange={(buddyType) => onFieldsChange({ buddyType })}
      />
      <fieldset className="grid gap-2">
        <legend className="text-sm font-semibold">快捷时间</legend>
        <div className="grid grid-cols-4 gap-2">
          {quickTimes.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={disabled("startsAt")}
              className="tap-feedback min-h-11 rounded-[12px] border border-border bg-card px-2 text-xs font-bold hover:border-primary hover:text-primary"
              onClick={() =>
                onFieldsChange({
                  timePreset: item.key,
                  startsAt: campusPresetLocalInput(item.key),
                })
              }
            >
              {item.label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 min-[430px]:grid-cols-2">
        <CampusDateTimeField
          label={<span className="flex items-center gap-1.5"><CalendarClock className="size-4 text-primary" />开始时间 <span className="text-destructive">必填</span></span>}
          value={fields.startsAt || ""}
          disabled={disabled("startsAt")}
          inputClassName="min-h-12 rounded-[14px]"
          description="按校园时间（北京时间）发起活动。"
          onValueChange={(value) => onFieldsChange({ startsAt: value, timePreset: "" })}
        />
        <CampusDateTimeField
          label="结束时间（可选）"
          value={fields.endsAt || ""}
          disabled={disabled("endsAt")}
          inputClassName="min-h-12 rounded-[14px]"
          description="留空时按开始后 6 小时计算。"
          onValueChange={(value) => onFieldsChange({ endsAt: value })}
        />
      </div>
      <CampusPlacePicker
        label="集合地点"
        required
        usage="meeting"
        selectedId={campusPlaceId}
        selectedLabel={campusPlaceLabel}
        onChange={onPlaceChange}
        disabled={disabled("campusPlaceId")}
      />
      <div className="grid gap-3 min-[430px]:grid-cols-2">
        <label className="grid gap-2 text-sm font-semibold">
          <span className="flex items-center gap-1.5"><UsersRound className="size-4 text-primary" />总人数</span>
          <Input
            type="number"
            min={2}
            max={12}
            value={fields.targetPeople || "2"}
            disabled={disabled("targetPeople")}
            className="min-h-12 rounded-[14px]"
            onChange={(event) => onFieldsChange({ targetPeople: event.target.value })}
          />
        </label>
        <label className="grid gap-2 text-sm font-semibold">
          <span className="flex items-center gap-1.5"><Gift className="size-4 text-primary" />预算说明（可选）</span>
          <Input
            value={fields.budget || ""}
            disabled={disabled("budget")}
            maxLength={80}
            placeholder="例如：人均 50 元内 / 各自承担"
            className="min-h-12 rounded-[14px]"
            onChange={(event) => onFieldsChange({ budget: event.target.value })}
          />
        </label>
      </div>
      <label className="grid gap-2 text-sm font-semibold">
        集合补充说明（可选）
        <Input
          value={fields.locationNote || ""}
          disabled={disabled("locationNote")}
          maxLength={80}
          placeholder="选择公共区域，不要公开宿舍房间或实时位置"
          className="min-h-12 rounded-[14px]"
          onChange={(event) => onFieldsChange({ locationNote: event.target.value })}
        />
      </label>
      {changeNotice ? (
        <p className="rounded-[14px] bg-amber-500/10 p-3 text-xs leading-5 text-amber-800 dark:text-amber-200">
          {changeNotice}
        </p>
      ) : null}
    </section>
  );
}
