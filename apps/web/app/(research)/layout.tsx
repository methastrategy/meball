import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/live/AppShell";
import { ResearchLocaleProvider } from "@/components/research/LocaleContext";
import { ResearchNavBar } from "@/components/research/ResearchNavBar";

export const metadata: Metadata = {
  title: "meBall — วิจัยโมเดล & Backtests",
  description: "Point-in-time football quant research and out-of-sample forecast evaluation.",
};

export default function ResearchLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell activeTab="research">
      <ResearchLocaleProvider>
        <div className="space-y-5">
          <ResearchNavBar />
          {children}
        </div>
      </ResearchLocaleProvider>
    </AppShell>
  );
}
