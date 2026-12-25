import type { Metadata, Viewport } from "next";

import "@fontsource-variable/fraunces";
import "@fontsource-variable/manrope";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "初衡 CHUHENG · 读懂身体的节奏",
    template: "%s · 初衡 CHUHENG",
  },
  description:
    "基于基础代谢、活动量和目标，生成个性化每日摄入、预计达成日期与 12 周趋势。",
  applicationName: "初衡 CHUHENG",
  keywords: ["健康测评", "基础代谢", "每日热量", "体重管理", "初衡"],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#173f35",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>
        <a className="skip-link" href="#main">
          跳到主要内容
        </a>
        {children}
      </body>
    </html>
  );
}
