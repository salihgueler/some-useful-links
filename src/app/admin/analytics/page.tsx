import { redirect } from "next/navigation";
import { linkStore } from "@/lib/services";

export default async function AnalyticsRedirect() {
  const page = await linkStore.getDefaultPage();
  redirect(`/admin/${page.slug}/analytics`);
}
