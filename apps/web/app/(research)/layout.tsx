import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/live/AppShell";
import { ResearchLocaleProvider } from "@/components/research/LocaleContext";
import { ResearchNavBar } from "@/components/research/ResearchNavBar";

export const metadata: Metadata = {
  title: "meBall — สถิติระบบ & ประวัติผลทำนาย",
  description: "Historical prediction ledger, calibration stats, and out-of-sample evaluation summary.",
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
