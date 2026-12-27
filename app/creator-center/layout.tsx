import type { ReactNode } from "react";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata = privatePageMetadata("创作中心 - 校园同学圈");
export default function CreatorCenterLayout({ children }: { children: ReactNode }) { return children; }
