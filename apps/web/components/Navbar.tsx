"use client";

import React, { useState } from "react";
import { Activity, ShieldCheck, Globe, Database } from "lucide-react";

export function Navbar() {
  const [lang, setLang] = useState<"en" | "th">("en");

  return (
    <header className="sticky top-0 z-50 w-full border-b border-pitch-border bg-pitch-dark/95 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-black tracking-wider">
            mB
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-bold text-lg text-slate-100 tracking-tight">meBall</span>
              <span className="text-[10px] uppercase font-semibold px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
                Quant Engine v1.1
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">
              {lang === "en" ? "Evidence-Driven Football Intelligence" : "แพลตฟอร์มวิเคราะห์ฟุตบอลเชิงปริมาณ"}
            </p>
          </div>
        </div>

        {/* Center Navigation Links */}
        <nav className="hidden md:flex items-center space-x-1 text-sm font-medium text-slate-300">
          <a href="#fixtures" className="touch-target px-3 py-2 rounded-md hover:text-white hover:bg-pitch-card transition-colors">
            {lang === "en" ? "Fixtures" : "โปรแกรมแข่ง"}
          </a>
          <a href="#live" className="touch-target px-3 py-2 rounded-md hover:text-white hover:bg-pitch-card transition-colors">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse mr-2" />
            {lang === "en" ? "Live Center" : "ผลบอลสด"}
          </a>
          <a href="#predictions" className="touch-target px-3 py-2 rounded-md hover:text-white hover:bg-pitch-card transition-colors">
            {lang === "en" ? "Predictions" : "การพยากรณ์"}
          </a>
          <a href="#calibration" className="touch-target px-3 py-2 rounded-md hover:text-white hover:bg-pitch-card transition-colors">
            {lang === "en" ? "Calibration Lab" : "ความแม่นยำ"}
          </a>
        </nav>

        {/* Right Status & Language Toggle */}
        <div className="flex items-center space-x-3">
          <div className="hidden lg:flex items-center space-x-1.5 text-xs text-emerald-400 bg-emerald-950/40 border border-emerald-800/40 px-2.5 py-1.5 rounded-full">
            <Database className="w-3.5 h-3.5" />
            <span>Sandbox Live</span>
          </div>

          <button
            onClick={() => setLang(lang === "en" ? "th" : "en")}
            className="touch-target px-3 py-1.5 rounded-lg border border-pitch-border bg-pitch-card hover:bg-pitch-elevated text-xs font-semibold text-slate-200 transition-colors"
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
