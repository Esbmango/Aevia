import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Aevia",
  description: "Aevia · Personal Life OS — 时间、行动与长期成长",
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
