import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = { title: "验证邮箱｜校园同学圈" };

export default function VerifyEmailLayout({ children }: { children: ReactNode }) {
  return children;
}
