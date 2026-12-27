import type { ReactNode } from "react";
import { privatePageMetadata } from "@/lib/public-metadata";

export const metadata = privatePageMetadata("设置 - 校园同学圈");
export default function SettingsLayout({ children }: { children: ReactNode }) { return children; }
