import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./design-system.css";
import {PwaProvider} from "@/components/pwa";

export const metadata: Metadata = {
  title: "Aevia",
  description: "Aevia · Personal Life OS — 时间、行动与长期成长",
  applicationName: "Aevia",
  appleWebApp: {capable:true,title:"Aevia",statusBarStyle:"default"},
  openGraph: {title:"Aevia",description:"Personal Life OS — 时间、行动与长期成长",type:"website",siteName:"Aevia"},
  twitter: {card:"summary",title:"Aevia",description:"Personal Life OS — 时间、行动与长期成长"},
  icons: {
    icon: [{url:"/icons/favicon-16.png",sizes:"16x16",type:"image/png"},{url:"/icons/favicon-32.png",sizes:"32x32",type:"image/png"},{url:"/favicon.svg",type:"image/svg+xml"}],
    apple: [{url:"/icons/apple-touch-icon-180.png",sizes:"180x180",type:"image/png"}],
  },
};

export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:[{media:"(prefers-color-scheme: light)",color:"#e9edf0"},{media:"(prefers-color-scheme: dark)",color:"#101214"}]};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials"/>
        <link rel="preload" href="/fonts/geist-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/>
        <link rel="preload" href="/fonts/space-grotesk-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous"/>
        <script dangerouslySetInnerHTML={{__html: `(function(){try{var appearance=JSON.parse(localStorage.getItem('aevia-appearance')||'null');if(!appearance||!['dark','light'].includes(appearance.theme))return;var root=document.documentElement;root.dataset.theme=appearance.theme;root.classList.toggle('dark',appearance.theme==='dark');root.style.colorScheme=appearance.theme;if(/^#[a-fA-F0-9]{6}$/.test(appearance.accent))root.style.setProperty('--primary',appearance.accent);}catch(e){}})();`}} />
      </head>
      <body className="antialiased"><PwaProvider>{children}</PwaProvider></body>
    </html>
  );
}
