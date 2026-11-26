import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./design-system.css";
import "./styles/tokens.css";
import "./styles/typography.css";
import "./styles/interface.css";
import {PwaProvider} from "@/components/pwa";
import {LocaleActivator} from "@/components/i18n";
import {LOCALE_PREPAINT_SCRIPT} from "@/lib/i18n";

export const metadata: Metadata = {
  title: "AETIVA",
  description: "AETIVA · Your life. Adaptively. — 时间、行动与长期成长",
  applicationName: "AETIVA",
  appleWebApp: {capable:true,title:"AETIVA",statusBarStyle:"default"},
  openGraph: {title:"AETIVA",description:"Your life. Adaptively. — 时间、行动与长期成长",type:"website",siteName:"AETIVA"},
  twitter: {card:"summary",title:"AETIVA",description:"Your life. Adaptively. — 时间、行动与长期成长"},
  icons: {
    icon: [{url:"/icons/favicon-16.png",sizes:"16x16",type:"image/png"},{url:"/icons/favicon-32.png",sizes:"32x32",type:"image/png"},{url:"/favicon.svg",type:"image/svg+xml"}],
    apple: [{url:"/icons/apple-touch-icon-180.png",sizes:"180x180",type:"image/png"}],
  },
};

export const viewport:Viewport={width:"device-width",initialScale:1,viewportFit:"cover",themeColor:[{media:"(prefers-color-scheme: light)",color:"#F3F0E9"},{media:"(prefers-color-scheme: dark)",color:"#1D1C1A"}]};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials"/>
        <link rel="preload" href="/fonts/instrument-sans-400.ttf" as="font" type="font/ttf" crossOrigin="anonymous"/>

        <script dangerouslySetInnerHTML={{__html: LOCALE_PREPAINT_SCRIPT}} />
        <script dangerouslySetInnerHTML={{__html: `(function(){try{var appearance=JSON.parse(localStorage.getItem('aevia-appearance')||'null');if(!appearance||!['dark','light'].includes(appearance.theme))return;var root=document.documentElement;root.dataset.theme=appearance.theme;root.classList.toggle('dark',appearance.theme==='dark');root.style.colorScheme=appearance.theme;root.style.setProperty('--primary',appearance.theme==='light'?'#205FDF':'#6A8CFF');if(/^#[a-fA-F0-9]{6}$/.test(appearance.accent))root.style.setProperty('--module-accent',appearance.accent);}catch(e){}})();`}} />
      </head>
      <body className="antialiased"><PwaProvider><LocaleActivator/>{children}</PwaProvider></body>
    </html>
  );
}
