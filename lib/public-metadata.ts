import type { Metadata } from "next";

const DEFAULT_SHARE_IMAGE = "/brand/gwtxq-og.png";

export function publicPageMetadata(input: {
  title: string;
  description: string;
  path: string;
  image?: string | null;
}): Metadata {
  const image = input.image || DEFAULT_SHARE_IMAGE;
  return {
    title: input.title,
    description: input.description,
    alternates: { canonical: input.path },
    robots: { index: true, follow: true },
    openGraph: {
      type: "website",
      locale: "zh_CN",
      siteName: "校园同学圈",
      title: input.title,
      description: input.description,
      url: input.path,
      images: [{ url: image, alt: input.title }],
    },
    twitter: {
      card: "summary",
      title: input.title,
      description: input.description,
      images: [image],
    },
  };
}

export function privatePageMetadata(title: string): Metadata {
  return {
    title,
    robots: { index: false, follow: false, noarchive: true },
  };
}
