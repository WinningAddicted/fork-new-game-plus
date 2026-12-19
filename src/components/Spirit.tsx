"use client";

/**
 * The little guide that travels with you. One shape throughout the game: the same
 * rotated diamond used for every stage marker, given a face. Nothing about the dark,
 * gold RPG palette changes — the warmth comes from the face, not from new colors.
 */
export type SpiritMood = "idle" | "happy" | "thinking" | "sleepy";

const FACE: Record<SpiritMood, React.ReactNode> = {
  idle: (
    <>
      <circle cx="-7" cy="-2" r="3.2" fill="var(--color-night)" />
      <circle cx="7" cy="-2" r="3.2" fill="var(--color-night)" />
      <path d="M-5 7 Q0 10 5 7" stroke="var(--color-night)" strokeWidth="2" strokeLinecap="round" fill="none" />
    </>
  ),
  happy: (
    <>
      <path d="M-9 -2 Q-7 2 -4 -2" stroke="var(--color-night)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M4 -2 Q7 2 9 -2" stroke="var(--color-night)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M-6 6 Q0 13 6 6" stroke="var(--color-night)" strokeWidth="2.4" strokeLinecap="round" fill="none" />
    </>
  ),
  thinking: (
    <>
      <circle cx="-7" cy="-3" r="3" fill="var(--color-night)" />
      <circle cx="7" cy="-4" r="3" fill="var(--color-night)" />
      <path d="M-4 8 Q2 5 7 8" stroke="var(--color-night)" strokeWidth="2" strokeLinecap="round" fill="none" />
    </>
  ),
  sleepy: (
    <>
      <path d="M-10 -2 Q-7 0 -4 -2" stroke="var(--color-night)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M4 -2 Q7 0 10 -2" stroke="var(--color-night)" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <circle cx="0" cy="8" r="1.6" fill="var(--color-night)" />
    </>
  ),
};

export function Spirit({ mood = "idle", size = 56, bob = true, className = "" }: { mood?: SpiritMood; size?: number; bob?: boolean; className?: string }) {
  return (
    <svg
      viewBox="-30 -30 60 60"
      width={size}
      height={size}
      role="img"
      aria-label={`Your companion spirit, looking ${mood}`}
      className={`${bob ? "spirit-bob" : ""} ${className}`}
    >
      <g className="spirit-blink" transform="rotate(45)">
        <rect x="-19" y="-19" width="38" height="38" rx="6" fill="var(--color-gold)" stroke="var(--color-vellum)" strokeWidth="1.5" />
      </g>
      <g>{FACE[mood]}</g>
    </svg>
  );
}

/** A short burst of light, for the moment a choice lands or a trail is completed. */
export function Sparkle({ className = "" }: { className?: string }) {
  const bits = [
    { x: -26, y: -10, r: 3, d: "0ms" },
    { x: 22, y: -18, r: 2, d: "90ms" },
    { x: 30, y: 6, r: 2.6, d: "160ms" },
    { x: -14, y: 20, r: 2, d: "60ms" },
    { x: 10, y: 26, r: 2.4, d: "200ms" },
    { x: -30, y: 14, r: 1.8, d: "130ms" },
  ];
  return (
    <svg viewBox="-40 -40 80 80" className={`pointer-events-none absolute inset-0 size-full ${className}`} aria-hidden>
      {bits.map((b, i) => (
        <circle key={i} cx={b.x} cy={b.y} r={b.r} fill="var(--color-gold)" className="spirit-sparkle" style={{ animationDelay: b.d }} />
      ))}
    </svg>
  );
}
