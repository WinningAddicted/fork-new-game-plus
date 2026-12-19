"use client";

import { findBosses, formatMonthSummary, MONTH_NAMES } from "@/lib/analytics/stats";
import { useYear } from "./Evidence";

const W = 1200;
const H = 260;
const x = (i: number) => (i + 0.5) * (W / 12);

/** A ridge drawn from recorded work hours, with each month as a full-height button over it. */
export function YearMap({ selected, select }: { selected: number | null; select: (m: number) => void }) {
  const { records, stats } = useYear();
  const bosses = new Set(findBosses(records, stats).map((b) => b.month));
  const max = Math.max(1, ...stats.months.map((m) => m.workHours));
  const y = (h: number) => H - 40 - (h / max) * (H - 110);
  const points = stats.months.map((m, i) => [x(i), y(m.workHours)] as const);
  const ridge = points.map(([px, py], i) => {
    if (!i) return `L${px} ${py}`;
    const [qx, qy] = points[i - 1];
    const mid = (qx + px) / 2;
    return `C${mid} ${qy} ${mid} ${py} ${px} ${py}`;
  }).join(" ");
  return (
    <div className="mt-5">
      <div className="relative overflow-hidden bg-vault" style={{ height: "17rem" }}>
        <svg aria-hidden viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full">
          <path d={`M0 ${H} L0 ${points[0][1]} ${ridge} L${W} ${points[11][1]} L${W} ${H} Z`} fill="var(--color-slate)" />
          <path d={`M0 ${points[0][1]} ${ridge} L${W} ${points[11][1]}`} fill="none" stroke="var(--color-lapis)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>
        <ol className="absolute inset-0 grid grid-cols-12">
          {stats.months.map((m, i) => {
            const boss = bosses.has(m.month);
            const name = MONTH_NAMES[i];
            return (
              <li key={m.month} className="relative">
                <button type="button" aria-pressed={selected === m.month} onClick={() => select(m.month)} aria-label={`${name}. ${formatMonthSummary(m)}${boss ? " Boss month." : ""}`}
                  className={`absolute inset-0 w-full focus-visible:-outline-offset-4 ${selected === m.month ? "bg-gold/15" : "hover:bg-vellum/5"}`}>
                  <span aria-hidden className="absolute left-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center" style={{ top: `${(points[i][1] / H) * 100}%` }}>
                    {m.milestones.length > 0 && <span className="absolute bottom-full mb-1 text-lg leading-none text-gold">{"⚑".repeat(Math.min(2, m.milestones.length))}</span>}
                    <span className={boss ? "size-5 rotate-45 bg-ember" : m.records ? "size-4 rounded-full bg-vellum" : "size-4 rounded-full border-2 border-dashed border-dusk bg-vault"} />
                  </span>
                  <span aria-hidden className={`absolute inset-x-0 bottom-2 text-center ${selected === m.month ? "font-bold text-gold" : ""}`}>{name.slice(0, 1)}<span className="hidden sm:inline">{name.slice(1, 3)}</span></span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="mt-2 flex flex-wrap gap-x-5 text-dusk">
        <span><span aria-hidden className="text-gold">⚑</span> milestone</span>
        <span><span aria-hidden className="mr-1.5 inline-block size-3 rotate-45 bg-ember" />boss: a month you described as hard</span>
        <span><span aria-hidden className="mr-1.5 inline-block size-3 rounded-full border-2 border-dashed border-dusk" />no records</span>
      </p>
    </div>
  );
}
