import type { ReactNode } from "react";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata = privatePageMetadata("消息 - 校园同学圈");
export default function MessagesLayout({ children }: { children: ReactNode }) { return children; }
