import { NotFoundContent } from "@/components/not-found-content";
import "./globals.css";

export default function GlobalNotFound() {
  return (
    <html lang="zh-CN">
      <head>
        <title>没有找到页面 - 校园同学圈</title>
        <meta name="robots" content="noindex,nofollow" />
      </head>
      <body>
        <NotFoundContent fullPage />
      </body>
    </html>
  );
}
