import { redirect } from "next/navigation";
import { linkStore } from "@/lib/services";

export default async function AdminPage() {
  const page = await linkStore.getDefaultPage();
  redirect(`/admin/${page.slug}/links`);
}
