import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Life Ops",
  description: "Your personal command center · 今日行动、目标与生活记录",
  other: {
    "codex-preview": "development",
  },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
