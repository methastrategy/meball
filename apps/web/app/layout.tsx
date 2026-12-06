import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "meBall 2.0 — Football Quant Intelligence Platform",
  description:
    "Evidence-driven football quantitative analytics, Dixon-Coles & Dynamic Elo distributions, and out-of-sample walk-forward evaluation.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#070b12] text-slate-100 antialiased flex flex-col">
        <main className="flex-1 w-full">{children}</main>
        <footer className="border-t border-slate-800/80 py-5 text-center text-xs text-slate-500">
          <p>
            meBall 2.0 Quant Intelligence · Point-in-Time Provenance · ISO 8601 UTC Storage / Asia/Bangkok Display
          </p>
        </footer>
      </body>
    </html>
  );
}
