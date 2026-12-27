import type { ReactNode } from "react";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata = privatePageMetadata("治理后台 - 校园同学圈");
export default function AdminLayout({ children }: { children: ReactNode }) { return children; }
