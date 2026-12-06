import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ResearchLocaleProvider } from "@/components/research/LocaleContext";
import { ResearchNavBar } from "@/components/research/ResearchNavBar";

export const metadata: Metadata = {
  title: "meBall 2.0 Research Preview",
  description: "Local-first football quant research and historical forecast evaluation.",
};

export default function ResearchLayout({ children }: { children: ReactNode }) {
  return (
    <ResearchLocaleProvider>
      <div className="mx-auto max-w-6xl">
        <ResearchNavBar />
        {children}
      </div>
    </ResearchLocaleProvider>
  );
}
