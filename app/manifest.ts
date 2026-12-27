import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "校园同学圈",
    short_name: "同学圈",
    description: "记录生活 · 认识同学 · 连接校园。面向广外同学的非官方校园社区。",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f3f4ef",
    theme_color: "#f3f4ef",
    lang: "zh-CN",
    categories: ["social", "education"],
    prefer_related_applications: false,
    icons: [
      {
        src: "/brand/gwtxq-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/gwtxq-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/gwtxq-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/brand/gwtxq-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
