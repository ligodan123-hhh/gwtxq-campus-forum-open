import type { ReactNode } from "react";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata = privatePageMetadata("发布内容 - 校园同学圈");
export default function NewPostLayout({ children }: { children: ReactNode }) { return children; }
