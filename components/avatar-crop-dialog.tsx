"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";

const VIEWPORT_WIDTH = 260;
const OUTPUT_WIDTH = 512;
const MAX_ZOOM = 3;

/**
 * 头像 / 封面的可视化裁剪：拖动图片选展示区域、滑杆缩放，确认后用 canvas
 * 输出 JPEG。纯前端实现，不引入新依赖，也不改上传接口。
 */
export function AvatarCropDialog({
  file,
  aspect = 1,
  title = "调整头像",
  description = "拖动图片选择要展示的部分，滑动缩放。",
  onCancel,
  onConfirm,
}: {
  file: File;
  aspect?: number;
  title?: string;
  description?: string;
  onCancel: () => void;
  onConfirm: (cropped: File) => void;
}) {
  const viewportHeight = Math.round(VIEWPORT_WIDTH / aspect);
  const outputHeight = Math.round(OUTPUT_WIDTH / aspect);
  const [src, setSrc] = useState<string | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    const image = new Image();
    image.onload = () => {
      setSize({ width: image.naturalWidth, height: image.naturalHeight });
      setOffset({ x: 0, y: 0 });
      setZoom(1);
    };
    image.onerror = () => setError("这张图片读不出来，换一张试试。");
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const baseScale = size
    ? Math.max(VIEWPORT_WIDTH / size.width, viewportHeight / size.height)
    : 1;

  const clampOffset = useCallback(
    (next: { x: number; y: number }, nextZoom: number) => {
      if (!size) return next;
      const scale = baseScale * nextZoom;
      const limitX = Math.max(0, (size.width * scale - VIEWPORT_WIDTH) / 2);
      const limitY = Math.max(0, (size.height * scale - viewportHeight) / 2);
      return {
        x: Math.min(limitX, Math.max(-limitX, next.x)),
        y: Math.min(limitY, Math.max(-limitY, next.y)),
      };
    },
    [baseScale, size, viewportHeight],
  );

  const changeZoom = (nextZoom: number) => {
    // 以视口中心为基准缩放：偏移量按比例放大/缩小，用户选好的构图不会跑偏。
    setOffset((current) =>
      clampOffset(
        {
          x: (current.x * nextZoom) / zoom,
          y: (current.y * nextZoom) / zoom,
        },
        nextZoom,
      ),
    );
    setZoom(nextZoom);
  };

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const confirm = async () => {
    if (!src || !size) return;
    setBusy(true);
    setError("");
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("图片读取失败"));
        element.src = src;
      });
      const scale = baseScale * zoom;
      const drawWidth = size.width * scale;
      const drawHeight = size.height * scale;
      const drawX = (VIEWPORT_WIDTH - drawWidth) / 2 + offset.x;
      const drawY = (viewportHeight - drawHeight) / 2 + offset.y;

      const canvas = document.createElement("canvas");
      canvas.width = OUTPUT_WIDTH;
      canvas.height = outputHeight;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("浏览器不支持图片裁剪");
      const ratio = OUTPUT_WIDTH / VIEWPORT_WIDTH;
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(
        image,
        drawX * ratio,
        drawY * ratio,
        drawWidth * ratio,
        drawHeight * ratio,
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((result) => resolve(result), "image/jpeg", 0.9),
      );
      if (!blob) throw new Error("图片裁剪失败");
      onConfirm(new File([blob], "cropped.jpg", { type: "image/jpeg" }));
    } catch {
      setError("裁剪没有成功，换一张图片或稍后再试。");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-sm rounded-[22px] border border-border bg-card p-5 shadow-xl"
      >
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>

        <div
          className="relative mx-auto mt-4 touch-none overflow-hidden rounded-[18px] bg-secondary/60"
          style={{ width: VIEWPORT_WIDTH, height: viewportHeight }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            dragRef.current = {
              startX: event.clientX,
              startY: event.clientY,
              originX: offset.x,
              originY: offset.y,
            };
          }}
          onWheel={(event) => {
            const next = Math.min(
              MAX_ZOOM,
              Math.max(1, zoom * (event.deltaY < 0 ? 1.08 : 1 / 1.08)),
            );
            changeZoom(Number(next.toFixed(2)));
          }}
          onPointerMove={(event) => {
            const drag = dragRef.current;
            if (!drag) return;
            setOffset(
              clampOffset(
                {
                  x: drag.originX + (event.clientX - drag.startX),
                  y: drag.originY + (event.clientY - drag.startY),
                },
                zoom,
              ),
            );
          }}
          onPointerUp={() => {
            dragRef.current = null;
          }}
          onPointerCancel={() => {
            dragRef.current = null;
          }}
        >
          {src && size ? (
            <img
              src={src}
              alt="待裁剪图片"
              draggable={false}
              className="pointer-events-none absolute max-w-none select-none"
              style={{
                width: size.width * baseScale * zoom,
                height: size.height * baseScale * zoom,
                left: (VIEWPORT_WIDTH - size.width * baseScale * zoom) / 2 + offset.x,
                top: (viewportHeight - size.height * baseScale * zoom) / 2 + offset.y,
              }}
            />
          ) : null}
        </div>

        <label className="mt-4 flex items-center gap-3 text-xs text-muted-foreground">
          <span className="shrink-0">缩放</span>
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.05}
            value={zoom}
            aria-label="图片缩放"
            className="h-8 w-full"
            onChange={(event) => changeZoom(Number(event.target.value))}
          />
        </label>

        {error ? (
          <p className="mt-2 text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-1 rounded-[14px]"
            onClick={onCancel}
            disabled={busy}
          >
            取消
          </Button>
          <Button
            type="button"
            className="h-11 flex-1 rounded-[14px]"
            onClick={() => void confirm()}
            disabled={busy || !size}
          >
            {busy ? "处理中…" : "使用这张"}
          </Button>
        </div>
      </div>
    </div>
  );
}