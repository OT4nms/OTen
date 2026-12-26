import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { SeasonDayEntry, SeasonStats } from "../types";

interface SessionsHeatmapProps {
  isAuthenticated?: boolean;
  title?: string;
  className?: string;
  weeksToShow?: number;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function buildEmptyDays(totalDays: number): SeasonDayEntry[] {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - (totalDays - 1));
  const out: SeasonDayEntry[] = [];
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    out.push({
      date: d.toISOString().slice(0, 10),
      chat: 0,
      code: 0,
      usage: 0,
      total: 0,
      level: 0,
    });
  }
  return out;
}

function formatShortDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
}

const CELL_TONES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: "bg-[#ebedf0] dark:bg-white/[0.06]",
  1: "bg-[#c6e8d2] dark:bg-[#0e4429]",
  2: "bg-[#86d2a4] dark:bg-[#006d32]",
  3: "bg-[#4caf79] dark:bg-[#26a641]",
  4: "bg-[#2d7a53] dark:bg-[#39d353]",
};

export function SessionsHeatmap({
  isAuthenticated = false,
  title = "Sessions",
  className = "",
  weeksToShow = 44,
}: SessionsHeatmapProps) {
  const [stats, setStats] = useState<SeasonStats | null>(null);
  const [hovered, setHovered] = useState<SeasonDayEntry | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setStats(null);
      return;
    }
    let active = true;
    void api
      .getSeasonActivity()
      .then((res) => {
        if (active) setStats(res);
      })
      .catch(() => {
        if (active) setStats(null);
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const totalCells = weeksToShow * 7;

  const { columns, monthTicks } = useMemo(() => {
    const source = stats?.days?.length ? stats.days : buildEmptyDays(365);
    const sliced = source.slice(-totalCells);
    const padded: Array<SeasonDayEntry | null> =
      sliced.length < totalCells ? [...Array(totalCells - sliced.length).fill(null), ...sliced] : sliced;

    const cols: Array<Array<SeasonDayEntry | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      cols.push(padded.slice(i, i + 7));
    }

    const ticks: Array<{ colIndex: number; label: string }> = [];
    let lastMonth = -1;
    cols.forEach((col, idx) => {
      const first = col.find((c) => c !== null);
      if (!first) return;
      const m = Number(first.date.slice(5, 7)) - 1;
      if (m !== lastMonth) {
        ticks.push({ colIndex: idx, label: MONTH_NAMES[m] || "" });
        lastMonth = m;
      }
    });

    return { columns: cols, monthTicks: ticks };
  }, [stats, totalCells]);

  return (
    <div
      className={`rounded-xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#111111] px-4 py-3.5 ${className}`}
    >
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <span className="text-[11px] font-medium text-[#52525b] dark:text-[#a1a1aa]">{title}</span>
        <span className="text-[10px] font-mono text-[#71717a] min-h-[14px] truncate">
          {hovered ? (
            <>
              <span className="text-[#111111] dark:text-[#fafafa]">{formatShortDate(hovered.date)}</span>
              {" · "}
              {hovered.total > 0 ? `${hovered.chat} chat · ${hovered.code} code` : "0"}
            </>
          ) : stats && stats.active_days > 0 ? (
            `${stats.active_days}d · ${stats.current_streak} streak`
          ) : (
            ""
          )}
        </span>
      </div>

      {/* Scroll-safe full-width grid matching compact Sessions look */}
      <div dir="ltr" className="overflow-x-auto pb-0.5">
        <div className="min-w-[380px]">
          <div
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
          >
            {columns.map((col, cIdx) => (
              <div key={cIdx} className="grid grid-rows-7 gap-[3px]">
                {col.map((cell, rIdx) =>
                  cell ? (
                    <button
                      key={cell.date}
                      type="button"
                      aria-label={`${cell.date}: ${cell.total}`}
                      onMouseEnter={() => setHovered(cell)}
                      onFocus={() => setHovered(cell)}
                      onMouseLeave={() => setHovered(null)}
                      className={`w-full aspect-square rounded-[2px] cursor-pointer transition-opacity hover:opacity-80 ${
                        CELL_TONES[cell.level]
                      }`}
                    />
                  ) : (
                    <span key={`e-${cIdx}-${rIdx}`} className="w-full aspect-square" />
                  )
                )}
              </div>
            ))}
          </div>

          {/* Compact month labels row underneath */}
          <div className="relative h-3.5 mt-1.5 select-none">
            {monthTicks.map((tick, idx) => {
              const pct = (tick.colIndex / columns.length) * 100;
              // Skip rightmost tick if too close to edge
              if (pct > 94) return null;
              return (
                <span
                  key={`${tick.label}-${idx}`}
                  className="absolute top-0 text-[9px] font-mono text-[#a1a1aa] dark:text-[#52525b]"
                  style={{ left: `${pct}%` }}
                >
                  {tick.label}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
