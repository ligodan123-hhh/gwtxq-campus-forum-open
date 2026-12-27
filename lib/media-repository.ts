"use client";

import type { MediaAsset, MediaPurpose, MediaUploadResult } from "@/lib/media-types";

const DATABASE_NAME = "gdufs-media-v1";
const DATABASE_VERSION = 1;
const BLOB_STORE = "blobs";
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const MAX_GIF_BYTES = 5 * 1024 * 1024;
const MAX_LONG_EDGE = 2560;
const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(BLOB_STORE)) database.createObjectStore(BLOB_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("无法打开图片存储"));
  });
}

async function saveBlob(id: string, blob: Blob) {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(BLOB_STORE, "readwrite");
    transaction.objectStore(BLOB_STORE).put(blob, id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("图片保存失败"));
  });
  database.close();
}

export async function readMediaBlob(id: string): Promise<Blob | null> {
  const database = await openDatabase();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const transaction = database.transaction(BLOB_STORE, "readonly");
    const request = transaction.objectStore(BLOB_STORE).get(id);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    request.onerror = () => reject(request.error ?? new Error("图片读取失败"));
  });
  database.close();
  return blob;
}

export async function deleteMediaBlob(id: string): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(BLOB_STORE, "readwrite");
    transaction.objectStore(BLOB_STORE).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("图片删除失败"));
  });
  database.close();
}

function canvasToBlob(canvas: HTMLCanvasElement, type: "image/jpeg" | "image/webp", quality: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("图片压缩失败")), type, quality);
  });
}

async function prepareImage(file: File) {
  if (file.type === "image/gif") {
    if (file.size > MAX_GIF_BYTES) throw new Error(`${file.name} 超过 GIF 5MB 限制`);
    const bitmap = await createImageBitmap(file);
    const dimensions = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return { blob: file as Blob, ...dimensions, mimeType: "image/gif" as const };
  }

  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const ratio = Math.min(1, MAX_LONG_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * ratio));
  const height = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("当前浏览器无法处理图片");
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const outputType: "image/jpeg" | "image/webp" = file.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  let blob = await canvasToBlob(canvas, outputType, 0.86);
  if (blob.size > 2 * 1024 * 1024) blob = await canvasToBlob(canvas, outputType, 0.72);
  if (blob.size > 2 * 1024 * 1024) blob = await canvasToBlob(canvas, outputType, 0.58);
  return { blob, width, height, mimeType: outputType };
}

export async function uploadMediaFiles(input: {
  files: File[];
  ownerId: string;
  purpose: MediaPurpose;
  remainingSlots: number;
}): Promise<MediaUploadResult> {
  const assets: MediaAsset[] = [];
  const errors: string[] = [];
  const files = input.files.slice(0, Math.max(0, input.remainingSlots));
  if (input.files.length > files.length) errors.push(`最多还能添加 ${input.remainingSlots} 张图片`);

  for (const file of files) {
    try {
      if (!ACCEPTED_TYPES.has(file.type)) throw new Error(`${file.name} 不是支持的图片格式`);
      if (file.size > MAX_SOURCE_BYTES) throw new Error(`${file.name} 超过 10MB 限制`);
      const prepared = await prepareImage(file);
      const id = `media-${input.ownerId}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
      await saveBlob(id, prepared.blob);
      assets.push({
        id,
        ownerId: input.ownerId,
        purpose: input.purpose,
        fileName: file.name,
        mimeType: prepared.mimeType,
        size: prepared.blob.size,
        width: prepared.width,
        height: prepared.height,
        alt: file.name.replace(/\.[^.]+$/, "") || "用户上传图片",
        status: "ready",
        auditStatus: "pending",
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `${file.name} 处理失败`);
    }
  }

  return { assets, errors };
}
