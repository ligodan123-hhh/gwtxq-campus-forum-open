"use client";

import { useEffect, useState } from "react";
import { ImageIcon } from "lucide-react";

import { readMediaBlob } from "@/lib/media-repository";
import { cn } from "@/lib/utils";

export function MediaImage({ assetId, alt, className }: { assetId: string; alt: string; className?: string }) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let active = true;
    let objectUrl = "";
    setUrl("");
    readMediaBlob(assetId)
      .then((blob) => {
        if (!blob || !active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => setUrl(""));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assetId]);

  if (!url) {
    return <span className={cn("flex items-center justify-center bg-secondary/55 text-muted-foreground", className)}><ImageIcon className="size-5" /></span>;
  }

  return <img src={url} alt={alt} className={cn("object-cover", className)} />;
}
