"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, LoaderCircle, Trash2 } from "lucide-react";

import { MediaImage } from "@/components/media-image";
import { Button } from "@/components/ui/button";
import { deleteMediaBlob, uploadMediaFiles } from "@/lib/media-repository";
import type { MediaAsset, MediaPurpose } from "@/lib/media-types";

export function MediaUploader({
  value,
  onChange,
  ownerId,
  purpose,
  maxFiles,
  label = "添加图片",
  showCoverSelection = false,
}: {
  value: MediaAsset[];
  onChange: (assets: MediaAsset[]) => void;
  ownerId: string;
  purpose: MediaPurpose;
  maxFiles: number;
  label?: string;
  showCoverSelection?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    try {
      const result = await uploadMediaFiles({ files: Array.from(files), ownerId, purpose, remainingSlots: maxFiles - value.length });
      onChange([...value, ...result.assets]);
      setError(result.errors.join("；"));
    } catch {
      setError("图片没有保存成功，请检查浏览器存储权限后重试。");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function remove(asset: MediaAsset) {
    onChange(value.filter((item) => item.id !== asset.id));
    await deleteMediaBlob(asset.id).catch(() => undefined);
  }

  function move(index: number, offset: -1 | 1) {
    const target = index + offset;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  }

  function setCover(index: number) {
    if (index <= 0 || !value[index]) return;
    const next = [...value];
    const [cover] = next.splice(index, 1);
    next.unshift(cover);
    onChange(next);
  }

  return (
    <section className="grid gap-3" aria-label="图片上传">
      {value.length ? (
        <div className="grid grid-cols-3 gap-2">
          {value.map((asset, index) => (
            <div key={asset.id} className="relative aspect-square overflow-hidden rounded-[14px] bg-secondary">
              <MediaImage assetId={asset.id} alt={asset.alt} className="size-full" />
              {showCoverSelection ? (
                index === 0 ? (
                  <span className="absolute left-1.5 top-1.5 rounded-full bg-black/60 px-2 py-1 text-[10px] font-bold text-white">封面</span>
                ) : (
                  <button type="button" className="absolute left-1.5 top-1.5 min-h-8 rounded-full bg-black/60 px-2 text-[10px] font-bold text-white" onClick={() => setCover(index)}>设为封面</button>
                )
              ) : null}
              <div className="absolute inset-x-1 bottom-1 flex items-center justify-between rounded-[10px] bg-black/48 p-0.5 text-white backdrop-blur-sm">
                <button type="button" aria-label="向前移动" className="flex size-8 items-center justify-center disabled:opacity-30" disabled={index === 0} onClick={() => move(index, -1)}><ArrowLeft className="size-3.5" /></button>
                <button type="button" aria-label="删除图片" className="flex size-8 items-center justify-center" onClick={() => void remove(asset)}><Trash2 className="size-3.5" /></button>
                <button type="button" aria-label="向后移动" className="flex size-8 items-center justify-center disabled:opacity-30" disabled={index === value.length - 1} onClick={() => move(index, 1)}><ArrowRight className="size-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      ) : null}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple={maxFiles > 1} className="sr-only" onChange={(event) => void addFiles(event.target.files)} />
      {value.length < maxFiles ? (
        <Button type="button" variant="outline" className="min-h-12 min-w-0 justify-start gap-3 whitespace-normal rounded-[15px] border-dashed text-left" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? <LoaderCircle className="size-5 animate-spin" /> : <ImagePlus className="size-5 text-primary" />}
          <span className="min-w-0 flex-1 leading-5">{busy ? "正在处理图片" : label}</span>
          <span className="ml-auto text-xs font-normal text-muted-foreground">{value.length}/{maxFiles}</span>
        </Button>
      ) : null}
      {error ? <p role="alert" className="rounded-[12px] bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive">{error}</p> : null}
    </section>
  );
}
