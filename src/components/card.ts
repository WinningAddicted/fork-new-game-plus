import type { CharacterStat } from "@/lib/domain/types";

/** Draws only what it is given; the caller passes stats computed from shareable records. */
export async function drawCard(year: number, stats: CharacterStat[], milestones: number): Promise<Blob> {
  await document.fonts.ready;
  const [w, h] = [1080, 1350];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  const display = (size: number) => `500 ${size}px "Grenze Gotisch Variable", serif`;
  const body = (size: number) => `${size}px "Alegreya Sans", sans-serif`;
  const text = (t: string, x: number, y: number, font: string, color: string) => { c.font = font; c.fillStyle = color; c.fillText(t, x, y); };

  c.fillStyle = "#101a36";
  c.fillRect(0, 0, w, h);
  c.strokeStyle = "#e6b54d";
  c.lineWidth = 6;
  c.strokeRect(40, 40, w - 80, h - 80);
  text("Fork: New Game+", 100, 150, display(52), "#e6b54d");
  text(String(year), 92, 420, display(300), "#f0e9d8");
  let y = 560;
  for (const s of stats) {
    text(s.name, 100, y, display(64), "#f0e9d8");
    c.textAlign = "right";
    text(s.display, w - 100, y, body(52), "#e6b54d");
    c.textAlign = "left";
    c.fillStyle = "#223160";
    c.fillRect(100, y + 30, w - 200, 28);
    c.fillStyle = "#e6b54d";
    c.fillRect(100, y + 30, ((w - 200) * (s.level ?? 0)) / 100, 28);
    y += 180;
  }
  if (stats.some((s) => s.key === "craft")) text(`${milestones} milestones logged`, 100, y, body(46), "#b4bdd9");
  if (!stats.length) text("This year keeps its numbers to itself.", 100, y, body(46), "#b4bdd9");
  text("Observed from shareable records. Not a score of a person.", 100, h - 100, body(32), "#b4bdd9");
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Card could not be drawn"))), "image/png"));
}
