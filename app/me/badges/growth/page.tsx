import { redirect } from "next/navigation";

export default function GrowthBadgesPage() {
  redirect("/me/badges?tab=badges");
}
