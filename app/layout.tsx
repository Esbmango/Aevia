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
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html: `(function(){try{var appearance=JSON.parse(localStorage.getItem('aevia-appearance')||'null');if(!appearance||!['dark','light'].includes(appearance.theme))return;var root=document.documentElement;root.dataset.theme=appearance.theme;root.classList.toggle('dark',appearance.theme==='dark');root.style.colorScheme=appearance.theme;if(/^#[a-fA-F0-9]{6}$/.test(appearance.accent))root.style.setProperty('--primary',appearance.accent);}catch(e){}})();`}} />
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
