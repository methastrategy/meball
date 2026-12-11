import type { Metadata, Viewport } from "next";
import { AppPreferencesProvider } from "@/components/live/AppPreferencesProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "meBall — ตารางบอลสด & สรุปทรรศนะ",
  description:
    "ตารางแข่งขันฟุตบอลสด ผลบอลวันนี้ และผลคัดกรองคู่บอล 1X2 และต่อ/รอง แบบอ่านง่าย",
};

export const viewport: Viewport = { viewportFit: "cover" };

const PRE_HYDRATION_SCRIPT = `(function(){try{var t=localStorage.getItem("meball-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;}else{document.documentElement.dataset.theme="dark";}var l=localStorage.getItem("meball-lang");if(l==="th"||l==="en"){document.documentElement.lang=l;}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="th" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PRE_HYDRATION_SCRIPT }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] antialiased">
        <AppPreferencesProvider>{children}</AppPreferencesProvider>
      </body>
    </html>
  );
}
