import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ResearchLocaleProvider } from "@/components/research/LocaleContext";
import { ResearchNavBar } from "@/components/research/ResearchNavBar";

export const metadata: Metadata = {
  title: "meBall 2.0 Research Preview",
  description: "Point-in-time football quant research and out-of-sample forecast evaluation.",
};

export default function ResearchLayout({ children }: { children: ReactNode }) {
  return (
    <ResearchLocaleProvider>
      <ResearchNavBar />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-6">
        {children}
      </div>
    </ResearchLocaleProvider>
  );
}
