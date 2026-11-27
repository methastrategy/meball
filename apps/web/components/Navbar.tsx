"use client";

import React from "react";
import { Activity, Globe, Database, Cpu, Calculator, BarChart2 } from "lucide-react";

export type NavSection = "live" | "predict" | "market" | "calibration";

interface Props {
  activeSection?: NavSection;
  onSelectSection?: (section: NavSection) => void;
  lang?: "en" | "th";
  onToggleLang?: () => void;
}

export function Navbar({
  activeSection = "live",
  onSelectSection = () => {},
  lang = "en",
  onToggleLang = () => {},
}: Props) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-pitch-border bg-pitch-dark/95 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <div
          onClick={() => onSelectSection("live")}
          className="flex items-center space-x-3 cursor-pointer select-none"
        >
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-black tracking-wider shadow">
            mB
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-lg text-slate-100 tracking-tight">meBall</span>
              <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                Quant Engine v1.2
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              {lang === "en" ? "Live Football & Quant Intelligence" : "ผลบอลสดและระบบพยากรณ์เชิงปริมาณ"}
            </p>
          </div>
        </div>

        {/* Center Category Navigation (SofaScore & Quant Hub) */}
        <nav className="hidden md:flex items-center space-x-1 text-xs font-semibold text-slate-300">
          <button
            onClick={() => onSelectSection("live")}
            className={`touch-target px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
              activeSection === "live"
                ? "bg-pitch-elevated text-emerald-400 border border-emerald-500/30 font-bold"
                : "text-slate-400 hover:text-white hover:bg-pitch-card"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>{lang === "en" ? "Live Scores" : "ผลบอลสด"}</span>
          </button>

          <button
            onClick={() => onSelectSection("predict")}
            className={`touch-target px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
              activeSection === "predict"
                ? "bg-pitch-elevated text-sky-400 border border-sky-500/30 font-bold"
                : "text-slate-400 hover:text-white hover:bg-pitch-card"
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Predictions Lab" : "ห้องพยากรณ์/เดาผล"}</span>
          </button>

          <button
            onClick={() => onSelectSection("market")}
            className={`touch-target px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
              activeSection === "market"
                ? "bg-pitch-elevated text-amber-400 border border-amber-500/30 font-bold"
                : "text-slate-400 hover:text-white hover:bg-pitch-card"
            }`}
          >
            <Calculator className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Market De-vig" : "คำนวณราคาต่อรอง"}</span>
          </button>

          <button
            onClick={() => onSelectSection("calibration")}
            className={`touch-target px-3.5 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
              activeSection === "calibration"
                ? "bg-pitch-elevated text-purple-400 border border-purple-500/30 font-bold"
                : "text-slate-400 hover:text-white hover:bg-pitch-card"
            }`}
          >
            <BarChart2 className="w-3.5 h-3.5" />
            <span>{lang === "en" ? "Calibration Lab" : "ตรวจสอบสถิติ"}</span>
          </button>
        </nav>

        {/* Right Status & Language Toggle */}
        <div className="flex items-center space-x-3">
          <div className="hidden lg:flex items-center space-x-1.5 text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 px-2.5 py-1.5 rounded-full">
            <Database className="w-3.5 h-3.5" />
            <span>SofaScore Engine Active</span>
          </div>

          <button
            onClick={onToggleLang}
            className="touch-target px-3 py-1.5 rounded-lg border border-pitch-border bg-pitch-card hover:bg-pitch-elevated text-xs font-semibold text-slate-200 transition-colors shadow-sm"
            title="Switch Language"
          >
            <Globe className="w-3.5 h-3.5 mr-1.5 inline text-sky-400" />
            {lang.toUpperCase()}
          </button>
        </div>
      </div>
    </header>
  );
}
