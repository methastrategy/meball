"use client";

import React from "react";
import { MatchEvent } from "../types";
import { AlertCircle, ArrowRightLeft, ShieldAlert } from "lucide-react";

interface Props {
  events: MatchEvent[];
  homeName: string;
  awayName: string;
}

export function MatchEventsTimeline({ events, homeName, awayName }: Props) {
  if (!events || events.length === 0) {
    return (
      <div className="p-8 text-center text-slate-500 text-xs bg-pitch-card rounded-xl border border-pitch-border">
        No match events recorded yet.
      </div>
    );
  }

  // Sort events chronologically
  const sortedEvents = [...events].sort((a, b) => a.minute - b.minute);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-400 font-semibold px-2 pb-2 border-b border-pitch-border/60">
        <span>{homeName}</span>
        <span className="text-[11px] font-mono uppercase tracking-wider text-slate-500">Timeline</span>
        <span>{awayName}</span>
      </div>

      <div className="relative border-l-2 border-pitch-border/60 ml-4 md:ml-1/2 space-y-4 py-2">
        {sortedEvents.map((evt) => {
          const isHome = evt.team === "home";

          return (
            <div key={evt.id} className="relative pl-6">
              {/* Timeline Minute Circle */}
              <div className="absolute -left-[17px] top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-pitch-elevated border-2 border-pitch-border flex items-center justify-center text-[10px] font-mono font-bold text-slate-200 shadow">
                {evt.minute}&apos;
              </div>

              {/* Event Content Card */}
              <div
                className={`p-3 rounded-xl border text-xs shadow-md ${
                  isHome
                    ? "bg-sky-950/20 border-sky-800/40"
                    : "bg-rose-950/20 border-rose-800/40"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    {/* Event Type Icon */}
                    {evt.event_type === "GOAL" && (
                      <span className="text-base" title="Goal">
                        ⚽
                      </span>
                    )}
                    {evt.event_type === "YELLOW_CARD" && (
                      <span className="w-3 h-4 bg-yellow-400 rounded-sm border border-slate-900 inline-block shadow-sm" />
                    )}
                    {evt.event_type === "RED_CARD" && (
                      <span className="w-3 h-4 bg-rose-600 rounded-sm border border-slate-900 inline-block shadow-sm" />
                    )}
                    {evt.event_type === "SUBSTITUTION" && (
                      <ArrowRightLeft className="w-4 h-4 text-emerald-400" />
                    )}
                    {evt.event_type === "VAR_DECISION" && (
                      <ShieldAlert className="w-4 h-4 text-amber-400" />
                    )}

                    <span className="font-bold text-slate-100">{evt.player_name}</span>
                  </div>

                  <span className="text-[10px] text-slate-400 font-mono">
                    {isHome ? homeName : awayName}
                  </span>
                </div>

                {/* Sub details: Assist / Sub in / Detail */}
                {(evt.assist_player_name || evt.sub_in_player_name || evt.detail) && (
                  <div className="mt-1 text-[11px] text-slate-400 flex items-center space-x-2">
                    {evt.assist_player_name && (
                      <span>Assist: <strong className="text-slate-300">{evt.assist_player_name}</strong></span>
                    )}
                    {evt.detail && <span className="italic text-slate-500">• {evt.detail}</span>}
                    {evt.var_reversed && (
                      <span className="text-rose-400 font-bold">• OVERTURNED BY VAR</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
