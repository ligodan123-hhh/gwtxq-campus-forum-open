import { redirect } from "next/navigation";

export default function FunctionalBadgesPage() {
  redirect("/me/badges?tab=permissions");
}
