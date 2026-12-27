import { getSiteOrigin } from "@/lib/runtime-config";

/**
 * 全站结构化数据：Organization + WebSite。
 * 帖子详情页另注入 Article JSON-LD。
 */
export function buildSiteJsonLd() {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: "校园同学圈",
        url: origin,
        logo: `${origin}/brand/gwtxq-icon-512.png`,
        description: "记录生活 · 认识同学 · 连接校园。面向广外同学的非官方校园社区。",
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        url: origin,
        name: "校园同学圈",
        publisher: { "@id": `${origin}/#organization` },
        inLanguage: "zh-CN",
      },
    ],
  };
}

export function buildArticleJsonLd(input: {
  title: string;
  description: string;
  url: string;
  image?: string | null;
  datePublished?: string | null;
  authorName?: string | null;
}) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title.slice(0, 110),
    description: input.description,
    url: input.url,
    image: input.image ? [new URL(input.image, origin).toString()] : [`${origin}/brand/gwtxq-og.png`],
    datePublished: input.datePublished || new Date().toISOString(),
    author: {
      "@type": "Person",
      name: input.authorName || "校园同学圈用户",
    },
    publisher: { "@id": `${origin}/#organization` },
  };
}

export function buildSoftwareAppJsonLd(input: {
  name: string;
  version: string;
  description: string;
  url: string;
  fileSize?: string;
  operatingSystem?: string;
}) {
  const origin = getSiteOrigin();
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    softwareVersion: input.version,
    description: input.description,
    url: input.url,
    fileSize: input.fileSize,
    operatingSystem: input.operatingSystem || "Android",
    applicationCategory: "SocialNetworkingApplication",
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "CNY",
    },
    publisher: { "@id": `${origin}/#organization` },
  };
}
