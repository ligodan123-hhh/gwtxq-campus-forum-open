import type { ReactNode } from "react";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata = privatePageMetadata("我的 - 校园同学圈");
export default function MeLayout({ children }: { children: ReactNode }) { return children; }
