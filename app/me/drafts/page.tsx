import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "草稿箱 - 校园同学圈",
};

export default function MeDraftsPage() {
  redirect("/creator-center?tab=drafts");
}
