import type { Exhibit } from "./types";

// Rotate the row of mouldings from room to room. Use the painting's home slot
// even when it hangs in two houses or appears on a postcard.
const styles = ["lacquer", "modern", "laurel", "wave", "deco", "gilt", "tile", "folk"] as const;
export type FrameStyle = typeof styles[number];
export const FRAME_INSET = 0.075;

export function frameFor(exhibit: Pick<Exhibit, "room" | "slot" | "artwork">): FrameStyle | null {
  if (exhibit.artwork?.mural) return null;
  return styles[(3 * exhibit.room + exhibit.slot) % styles.length];
}

// Outer edge, face, inlay and accent. The carved finials use the same palette.
export const finishes = {
  lacquer: ["#28161c", "#b22f23", "#ffcf72", "#25181d"],
  modern: ["#191e24", "#fff1d3", "#e1492d", "#1656a1"],
  laurel: ["#183834", "#22624e", "#c8dc86", "#edac4d"],
  wave: ["#132749", "#224f86", "#81d7d5", "#fff1c4"],
  deco: ["#29152c", "#532549", "#ffd781", "#45c7b5"],
  gilt: ["#532a15", "#c38032", "#ffe399", "#83451b"],
  tile: ["#163560", "#fff3da", "#1752a6", "#25a8ab"],
  folk: ["#641934", "#b53057", "#fff2cb", "#f7b83b"],
} as const;

const canvases = new Map<string, HTMLCanvasElement>();

/** Four rails with square corner blocks. The city version has room for the word
 * above the picture. Both formats keep the same motif scale and rail width. */
export function frameCanvas(style: FrameStyle, tall = false) {
  const key = style + (tall ? "-tall" : "");
  const cached = canvases.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  const w = canvas.width = 640, h = canvas.height = tall ? 788 : w;
  const rail = w * FRAME_INSET, mid = rail / 2;
  const ctx = canvas.getContext("2d")!;
  const [edge, face, inlay, accent] = finishes[style];
  const brass = "#e4ac54";
  const trim = style === "modern" ? edge : style === "tile" || style === "wave" ? inlay : brass;

  function oval(x: number, y: number, rx: number, ry: number, color: string, angle = 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    ctx.fill();
  }

  function diamond(x: number, y: number, radius: number, color: string) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - radius);
    ctx.lineTo(x + radius, y);
    ctx.lineTo(x, y + radius);
    ctx.lineTo(x - radius, y);
    ctx.fill();
  }

  function flower(x: number, y: number, petals: number, radius: number, color: string, center: string) {
    for (let i = 0; i < petals; i++) {
      const a = Math.PI * 2 * i / petals;
      oval(x + Math.cos(a) * radius, y + Math.sin(a) * radius, radius * .87, radius * .46, color, a);
    }
    oval(x, y, radius * .6, radius * .6, center);
  }

  // Draw one repeat centred on (0, 0), with the outside edge above it.
  function repeat(i: number, step: number) {
    switch (style) {
      case "lacquer":
        ctx.strokeStyle = inlay;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-step/2, 0);
        for (const [x, y] of [[-15, 0], [-15, -9], [5, -9], [5, 2], [-4, 2], [-4, -3],
          [-4, 9], [15, 9], [15, 0], [step/2, 0]]) ctx.lineTo(x, y);
        ctx.stroke();
        break;
      case "modern": {
        const color = [inlay, face, "#f6b921", face, accent, face][i % 6];
        ctx.fillStyle = edge;
        ctx.fillRect(-step/2, -16, step + .5, 32);
        ctx.fillStyle = color;
        ctx.fillRect(-step/2 + 2, -16, step - 4, 32);
        if (i % 2) {
          ctx.fillStyle = edge;
          ctx.fillRect(-step/2, i % 3 ? -8 : 5, step, 4);
        }
        break;
      }
      case "laurel":
        ctx.fillStyle = brass;
        ctx.fillRect(-step/2, -1, step + 1, 2);
        for (const side of [-1, 1]) {
          oval(-4, side * 6, 11, 4, inlay, side * .45);
          oval(10, side * 6, 2.5, 2.5, accent);
        }
        break;
      case "wave":
        for (const r of [5, 11, 17]) {
          ctx.beginPath();
          ctx.arc(0, 9, r, Math.PI, 2 * Math.PI);
          ctx.strokeStyle = r === 11 ? accent : inlay;
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        oval(step / 2, -6, 3, 3, accent);
        break;
      case "deco":
        ctx.beginPath();
        for (let ray = -3; ray <= 3; ray++) {
          ctx.moveTo(0, 11);
          ctx.lineTo(ray * 6, -12 + 1.2 * ray * ray);
        }
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = inlay;
        ctx.stroke();
        diamond(step / 2, 3, 5, accent);
        break;
      case "gilt": {
        const glow = ctx.createRadialGradient(-3, -4, 0, 0, 0, 11);
        glow.addColorStop(0, "#fff7bf");
        glow.addColorStop(.6, "#efb04c");
        glow.addColorStop(1, accent);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, Math.PI * 2);
        ctx.fill();
        diamond(step / 2, 0, 4, inlay);
        break;
      }
      case "tile":
        ctx.fillStyle = i % 2 ? inlay : face;
        ctx.fillRect(-step/2, -16, step + .5, 32);
        flower(0, 0, 4, 7, i % 2 ? face : inlay, accent);
        break;
      case "folk":
        for (const side of [-1, 1]) {
          oval(18, side * 5, 6.8, 3.4, "#8fdbac", side * .55);
        }
        flower(0, 0, 6, 6.6, inlay, accent);
        diamond(-16, 0, 4, accent);
        break;
    }
  }

  function corner() {
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, rail, rail);
    ctx.fillStyle = trim;
    ctx.fillRect(3, 3, 42, 42);
    ctx.fillStyle = face;
    ctx.fillRect(6, 6, 36, 36);
    ctx.translate(mid, mid);
    switch (style) {
      case "modern":
        ctx.fillStyle = edge;
        ctx.fillRect(-18, -18, 36, 36);
        ctx.fillStyle = "#f6b921";
        ctx.fillRect(-12, -12, 24, 24);
        break;
      case "laurel": case "folk": case "tile":
        flower(0, 0, 8, 9, style === "laurel" ? "#ffedad" : inlay, accent);
        break;
      case "gilt":
        oval(0, 0, 18, 18, accent);
        flower(0, 0, 10, 9, inlay, face);
        break;
      case "wave": case "deco": case "lacquer":
        diamond(0, 0, 18, inlay);
        diamond(0, 0, 12, edge);
        if (style === "wave") ctx.rotate(Math.PI / 4);
        diamond(0, 0, style === "wave" ? 13 : 7, accent);
        break;
    }
  }

  if (tall) {
    // Recessed linen mat between the artwork and word banner.
    ctx.fillStyle = "#fff2d9";
    ctx.fillRect(0, 0, w, h);
  }
  const spacing = { lacquer: 42, modern: 69, laurel: 32, wave: 36, deco: 50, gilt: 29, tile: 34, folk: 46 };
  for (let side = 0; side < 4; side++) {
    const length = (side % 2 ? h : w) - rail * 2;
    ctx.save();
    ctx.translate(side === 1 || side === 2 ? w : 0, side >= 2 ? h : 0);
    ctx.rotate(side * Math.PI / 2);
    ctx.save();
    corner();
    ctx.restore();

    ctx.translate(rail, 0);
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, length, rail);
    ctx.fillStyle = trim;
    ctx.fillRect(0, 3, length, rail - 6);
    ctx.fillStyle = face;
    ctx.fillRect(0, 8, length, rail - 16);
    const count = Math.round(length / spacing[style]), step = length / count;
    for (let i = 0; i < count; i++) {
      ctx.save();
      ctx.translate((i + .5) * step, mid);
      repeat(i, step);
      ctx.restore();
    }
    // Moulding highlights also give the flat study cards a bevel.
    const shade = ctx.createLinearGradient(0, 0, 0, rail);
    shade.addColorStop(0, "#0004");
    shade.addColorStop(.08, "#fff7");
    shade.addColorStop(.18, "#0003");
    shade.addColorStop(.32, "#fff1");
    shade.addColorStop(.78, "#0001");
    shade.addColorStop(.84, "#fff6");
    shade.addColorStop(1, "#0007");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, length, rail);
    ctx.restore();
  }
  canvases.set(key, canvas);
  return canvas;
}
