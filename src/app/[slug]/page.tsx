import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicLinkPage } from "@/components/links/PublicLinkPage";
import { linkStore } from "@/lib/services";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const page = await linkStore.getEnabledLinks(slug);
    return {
      title: page.meta.title,
      description: page.meta.subtitle,
      alternates: { canonical: page.meta.url },
      openGraph: {
        title: page.meta.title,
        description: page.meta.subtitle,
        url: page.meta.url,
      },
    };
  } catch {
    return {};
  }
}

export default async function SlugPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  try {
    const page = await linkStore.getEnabledLinks(slug);
    return <PublicLinkPage page={page} />;
  } catch {
    notFound();
  }
}
