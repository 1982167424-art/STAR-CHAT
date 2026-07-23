import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "STAR-CHAT - AI 智能助手",
  description: "STAR-CHAT 是一款优雅的 AI 聊天助手，支持多设备同步",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">
        {children}
      </body>
    </html>
  );
}
