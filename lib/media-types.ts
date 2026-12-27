export type MediaPurpose = "post" | "comment" | "message" | "avatar" | "cover";
export type MediaStatus = "processing" | "ready" | "failed";

export type MediaAsset = {
  id: string;
  ownerId: string;
  purpose: MediaPurpose;
  fileName: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  size: number;
  width: number;
  height: number;
  alt: string;
  status: MediaStatus;
  auditStatus: "pending" | "approved" | "rejected" | "hidden";
  createdAt: string;
};

export type MediaUploadResult = {
  assets: MediaAsset[];
  errors: string[];
};
