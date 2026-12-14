"use client";

import React, { useMemo, useState } from "react";
import { ProbabilityBar } from "@/components/research/ProbabilityBar";
import { ProvenanceBadges } from "@/components/research/ResearchStateBanner";
import { ScoreMatrixGrid } from "@/components/research/ScoreMatrixGrid";
import { useResearchLocale } from "@/components/research/LocaleContext";

function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function tau(x: number, y: number, lh: number, la: number, rho: number): number {
  if (x === 0 && y === 0) return 1 - lh * la * rho;
  if (x === 0 && y === 1) return 1 + lh * rho;
  if (x === 1 && y === 0) return 1 + la * rho;
  if (x === 1 && y === 1) return 1 - rho;
  return 1;
}

export default function LabPage() {
  const { t } = useResearchLocale();
  const [lambdaHome, setLambdaHome] = useState(1.65);
  const [lambdaAway, setLambdaAway] = useState(1.15);
  const [rho, setRho] = useState(-0.06);
  const [ahiLine, setAhiLine] = useState(-0.5);
  const [mktHomeOdds, setMktHomeOdds] = useState(1.95);
  const [mktDrawOdds, setMktDrawOdds] = useState(3.55);
  const [mktAwayOdds, setMktAwayOdds] = useState(4.10);
  const [mktAhiOdds, setMktAhiOdds] = useState(1.92);

  const sim = useMemo(() => {
    const maxG = 8;
    const lower = Math.max(-1 / lambdaHome, -1 / lambdaAway) + 1e-5;
    const upper = Math.min(1, 1 / (lambdaHome * lambdaAway)) - 1e-5;
    const clampedRho = lower <= upper ? Math.max(lower, Math.min(upper, rho)) : 0;

    const matrix: number[][] = [];
    let total = 0;
    for (let x = 0; x <= maxG; x++) {
      const row: number[] = [];
      const ph = (Math.exp(-lambdaHome) * Math.pow(lambdaHome, x)) / factorial(x);
      for (let y = 0; y <= maxG; y++) {
        const pa = (Math.exp(-lambdaAway) * Math.pow(lambdaAway, y)) / factorial(y);
        const p = Math.max(0, tau(x, y, lambdaHome, lambdaAway, clampedRho) * ph * pa);
        row.push(p);
        total += p;
      }
      matrix.push(row);
    }

    let pH = 0, pD = 0, pA = 0, pO25 = 0, pBtts = 0;
    let pFw = 0, pHw = 0, pP = 0, pHl = 0, pFl = 0;

    for (let x = 0; x <= maxG; x++) {
      for (let y = 0; y <= maxG; y++) {
        const p = total > 0 ? matrix[x][y] / total : 0;
        matrix[x][y] = p;
        if (x > y) pH += p;
        else if (x === y) pD += p;
        else pA += p;

        if (x + y > 2) pO25 += p;
        if (x >= 1 && y >= 1) pBtts += p;

        const d = x - y + ahiLine;
        if (d > 0.25 + 1e-9) pFw += p;
        else if (Math.abs(d - 0.25) <= 1e-9) pHw += p;
        else if (Math.abs(d) <= 1e-9) pP += p;
        else if (Math.abs(d + 0.25) <= 1e-9) pHl += p;
        else pFl += p;
      }
    }

    const expReturn = pFw + 0.5 * pHw - 0.5 * pHl - pFl;
    const winProb = pFw + 0.5 * pHw;
    const loseProb = pFl + 0.5 * pHl;
    const fairAhiOdds = winProb > 1e-6 ? 1 + loseProb / winProb : null;
    const ahiEvPct = mktAhiOdds > 1 ? ((mktAhiOdds - 1) * winProb - loseProb) * 100 : 0;

    const valid1x2 = mktHomeOdds > 1 && mktDrawOdds > 1 && mktAwayOdds > 1;
    const invH = valid1x2 ? 1 / mktHomeOdds : 0;
    const invD = valid1x2 ? 1 / mktDrawOdds : 0;
    const invA = valid1x2 ? 1 / mktAwayOdds : 0;
    const overround = invH + invD + invA;
    const mktShinH = overround > 0 ? invH / overround : 0;
    const edgeHomePct = valid1x2 ? (pH * mktHomeOdds - 1) * 100 : 0;

    return {
      matrix,
      pH,
      pD,
      pA,
      pO25,
      pBtts,
      pFw,
      pHw,
      pP,
      pHl,
      pFl,
      expReturn,
      fairAhiOdds,
      ahiEvPct,
      overround,
      mktShinH,
      edgeHomePct,
    };
  }, [lambdaHome, lambdaAway, rho, ahiLine, mktHomeOdds, mktDrawOdds, mktAwayOdds, mktAhiOdds]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--ink-primary)]">
            {t("Lab", "ห้องทดลองโมเดล")}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {t(
              "Interactive Dixon-Coles & AHI parameter sandbox. Calculations stay local and never mutate the ledger.",
              "ทดลองปรับพารามิเตอร์ Dixon-Coles และ AHI แบบจำลอง โดยไม่บันทึกลงสมุดบันทึกคำพยากรณ์จริง"
            )}
          </p>
        </div>
        <ProvenanceBadges isDemo />
      </header>

      <section className="grid gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 sm:grid-cols-2 lg:grid-cols-4">
        <label className="space-y-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="font-mono-num flex justify-between">
            <span>λ Home</span>
            <span className="font-semibold text-[var(--accent-pick)]">{lambdaHome.toFixed(2)}</span>
          </span>
          <input
            type="range"
            min="0.30"
            max="3.50"
            step="0.05"
            value={lambdaHome}
            onChange={(e) => setLambdaHome(Number(e.target.value))}
            className="touch-target w-full accent-[var(--accent-pick)]"
          />
        </label>

        <label className="space-y-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="font-mono-num flex justify-between">
            <span>λ Away</span>
            <span className="font-semibold text-[var(--accent-live)]">{lambdaAway.toFixed(2)}</span>
          </span>
          <input
            type="range"
            min="0.30"
            max="3.50"
            step="0.05"
            value={lambdaAway}
            onChange={(e) => setLambdaAway(Number(e.target.value))}
            className="touch-target w-full accent-[var(--accent-live)]"
          />
        </label>

        <label className="space-y-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="font-mono-num flex justify-between">
            <span>Dixon-Coles ρ</span>
            <span className="font-semibold text-[var(--accent-hdp)]">{rho.toFixed(2)}</span>
          </span>
          <input
            type="range"
            min="-0.25"
            max="0.15"
            step="0.01"
            value={rho}
            onChange={(e) => setRho(Number(e.target.value))}
            className="touch-target w-full accent-[var(--accent-hdp)]"
          />
        </label>

        <label className="space-y-1.5 text-xs text-[var(--ink-secondary)]">
          <span className="font-mono-num flex justify-between">
            <span>AHI Home Line (DEMO)</span>
            <span className="font-semibold text-[var(--ink-primary)]">{ahiLine > 0 ? `+${ahiLine.toFixed(2)}` : ahiLine.toFixed(2)}</span>
          </span>
          <select
            value={ahiLine}
            onChange={(e) => setAhiLine(Number(e.target.value))}
            className="touch-target font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
          >
            {Array.from({ length: 17 }, (_, i) => Number((-2.0 + 0.25 * i).toFixed(2))).map((l) => (
              <option key={l} value={l}>
                {l > 0 ? `+${l.toFixed(2)}` : l.toFixed(2)}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">1X2 Simulated</h2>
          <div className="mt-3">
            <ProbabilityBar probHome={sim.pH} probDraw={sim.pD} probAway={sim.pA} />
          </div>
        </div>
        <div className="font-mono-num rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">Totals & BTTS</h2>
          <p className="mt-2 text-sm font-semibold text-[var(--accent-pick)]">Over 2.5: {(sim.pO25 * 100).toFixed(1)}%</p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">BTTS Yes: {(sim.pBtts * 100).toFixed(1)}%</p>
        </div>
        <div className="font-mono-num rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            AHI {ahiLine > 0 ? `+${ahiLine.toFixed(2)}` : ahiLine.toFixed(2)} (DEMO)
          </h2>
          <p className="mt-2 text-xs text-[var(--ink-secondary)]">
            FW {(sim.pFw * 100).toFixed(1)}% · HW {(sim.pHw * 100).toFixed(1)}% · P {(sim.pP * 100).toFixed(1)}% · HL{" "}
            {(sim.pHl * 100).toFixed(1)}% · FL {(sim.pFl * 100).toFixed(1)}%
          </p>
          <p className={`mt-1 text-sm font-bold ${sim.expReturn >= 0 ? "text-[var(--accent-pick)]" : "text-[var(--accent-live)]"}`}>
            E[Return]: {sim.expReturn >= 0 ? "+" : ""}
            {sim.expReturn.toFixed(4)}
            {sim.fairAhiOdds ? ` · Fair Odds: ${sim.fairAhiOdds.toFixed(3)}` : ""}
          </p>
        </div>
      </section>

      {/* De-vig & Value Edge Calculator */}
      <section className="space-y-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--ink-primary)]">
            Market De-vig &amp; Value Edge (EV) Calculator (DEMO)
          </h2>
          <span className="font-mono-num text-xs text-[var(--ink-muted)]">
            Overround: {(sim.overround * 100).toFixed(2)}% (Margin {((sim.overround - 1) * 100).toFixed(2)}%)
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          <label className="space-y-1 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono-num">Market 1 (Home)</span>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={mktHomeOdds}
              onChange={(e) => setMktHomeOdds(Number(e.target.value))}
              className="touch-target font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
            />
          </label>
          <label className="space-y-1 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono-num">Market X (Draw)</span>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={mktDrawOdds}
              onChange={(e) => setMktDrawOdds(Number(e.target.value))}
              className="touch-target font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
            />
          </label>
          <label className="space-y-1 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono-num">Market 2 (Away)</span>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={mktAwayOdds}
              onChange={(e) => setMktAwayOdds(Number(e.target.value))}
              className="touch-target font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
            />
          </label>
          <label className="space-y-1 text-xs text-[var(--ink-secondary)]">
            <span className="font-mono-num">Market AHI Home Odds</span>
            <input
              type="number"
              step="0.01"
              min="1.01"
              value={mktAhiOdds}
              onChange={(e) => setMktAhiOdds(Number(e.target.value))}
              className="touch-target font-mono-num w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--ink-primary)]"
            />
          </label>
        </div>
        <div className="font-mono-num flex flex-wrap gap-4 text-xs">
          <span className={sim.edgeHomePct >= 0 ? "font-semibold text-[var(--accent-pick)]" : "font-semibold text-[var(--accent-live)]"}>
            1X2 Home EV: {sim.edgeHomePct >= 0 ? "+" : ""}
            {sim.edgeHomePct.toFixed(2)}% (Market Implied {(sim.mktShinH * 100).toFixed(1)}%)
          </span>
          <span className={sim.ahiEvPct >= 0 ? "font-semibold text-[var(--accent-pick)]" : "font-semibold text-[var(--accent-live)]"}>
            AHI ({ahiLine > 0 ? `+${ahiLine.toFixed(2)}` : ahiLine.toFixed(2)}) EV:{" "}
            {sim.ahiEvPct >= 0 ? "+" : ""}
            {sim.ahiEvPct.toFixed(2)}%
          </span>
        </div>
      </section>

      <section className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
        <h2 className="mb-3 text-sm font-semibold text-[var(--ink-primary)]">Simulated Joint Score Matrix (DEMO)</h2>
        <ScoreMatrixGrid matrix={sim.matrix} homeName="Home (Sim)" awayName="Away (Sim)" />
      </section>
    </div>
  );
}
