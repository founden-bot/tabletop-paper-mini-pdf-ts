/**
 * Pure TypeScript Tabletop RPG Paper Miniature & VTT Token Engine (100% browser-side, zero uploads).
 *
 * Generates exact 1:1 physical-millimeter foldable paper standee miniatures for D&D, Pathfinder,
 * Call of Cthulhu (CoC), and skirmish tabletop games (25.4 mm / 1" Medium, 50.8 mm / 2" Large,
 * 76.2 mm / 3" Huge, 20 mm Small) plus matching circular VTT tokens (Roll20, Foundry VTT,
 * Owlbear Rodeo, Cocofolia) with optional pop-out framing, DM unit numbers (#1..#12),
 * dark silhouette or mirrored color back artwork, 50 mm scale bar A4/US Letter PDF, and ZIP export.
 */

import { strToU8, zipSync } from "fflate";

export type MiniScaleId = "small" | "medium" | "large" | "huge";
export type BackStyle = "silhouette" | "mirrored";
export type BaseType = "tent" | "slot";
export type PaperSize = "a4" | "letter";
export type TokenRingStyle = "gold" | "silver" | "obsidian" | "crimson" | "emerald" | "none";

export interface MiniScaleSpec {
  id: MiniScaleId;
  baseWidthMm: number;
  artHeightMm: number;
  gridLabel: string;
}

export const MINI_SCALES: Record<MiniScaleId, MiniScaleSpec> = {
  small: { id: "small", baseWidthMm: 20, artHeightMm: 29, gridLabel: "20 mm (Small)" },
  medium: { id: "medium", baseWidthMm: 25.4, artHeightMm: 38, gridLabel: "1 in / 25 mm (Medium)" },
  large: { id: "large", baseWidthMm: 50.8, artHeightMm: 66, gridLabel: "2 in / 50 mm (Large)" },
  huge: { id: "huge", baseWidthMm: 76.2, artHeightMm: 94, gridLabel: "3 in / 75 mm (Huge)" },
};

export interface PaperMiniConfig {
  scale: MiniScaleId;
  backStyle: BackStyle;
  baseType: BaseType;
  paper: PaperSize;
  copies: number; // 1 to 12
  numberUnits: boolean;
  borderMm: number; // white cut margin around character (1 to 3 mm)
  ringStyle: TokenRingStyle;
  popOutToken: boolean;
  removeBg: boolean;
  label: string;
}

export const DEFAULT_PAPERMINI_CONFIG: PaperMiniConfig = {
  scale: "medium",
  backStyle: "silhouette",
  baseType: "tent",
  paper: "a4",
  copies: 4,
  numberUnits: true,
  borderMm: 1.5,
  ringStyle: "gold",
  popOutToken: true,
  removeBg: false,
  label: "",
};

export interface TrimmedArt {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

const PT_PER_MM = 72 / 25.4;

/** Decode any uploaded image File or Blob into an HTMLCanvasElement. */
export async function fileToCanvas(blob: Blob, maxSide = 1600): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = url;
    });
    const ratio = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const w = Math.max(1, Math.round(img.naturalWidth * ratio));
    const h = Math.max(1, Math.round(img.naturalHeight * ratio));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D unavailable");
    ctx.drawImage(img, 0, 0, w, h);
    return c;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Optional edge flood-fill background removal for JPG/non-transparent uploads. */
function stripCornerBackground(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  if (!ctx) return src;
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;

  // Sample average of 4 corners
  const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
  let r0 = 0, g0 = 0, b0 = 0, opaqueCount = 0;
  for (const idx of corners) {
    if (d[idx + 3] > 200) {
      r0 += d[idx];
      g0 += d[idx + 1];
      b0 += d[idx + 2];
      opaqueCount++;
    }
  }
  if (opaqueCount === 0) return out;
  r0 /= opaqueCount;
  g0 /= opaqueCount;
  b0 /= opaqueCount;

  const tolSq = 46 * 46;
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const tryPush = (x: number, y: number) => {
    const p = y * w + x;
    if (visited[p]) return;
    const o = p * 4;
    if (d[o + 3] < 24) {
      visited[p] = 1;
      queue[tail++] = p;
      return;
    }
    const dr = d[o] - r0;
    const dg = d[o + 1] - g0;
    const db = d[o + 2] - b0;
    if (dr * dr + dg * dg + db * db <= tolSq) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    tryPush(x, 0);
    tryPush(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryPush(0, y);
    tryPush(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    d[p * 4 + 3] = 0;
    const x = p % w;
    const y = (p - x) / w;
    if (x > 0) tryPush(x - 1, y);
    if (x + 1 < w) tryPush(x + 1, y);
    if (y > 0) tryPush(x, y - 1);
    if (y + 1 < h) tryPush(x, y + 1);
  }

  ctx.putImageData(img, 0, 0);
  return out;
}

/** Trim transparent padding around the character silhouette. */
export function prepareTrimmedArt(src: HTMLCanvasElement, removeBg: boolean): TrimmedArt {
  const work = removeBg ? stripCornerBackground(src) : src;
  const w = work.width;
  const h = work.height;
  const ctx = work.getContext("2d");
  if (!ctx) return { canvas: work, width: w, height: h };
  const d = ctx.getImageData(0, 0, w, h).data;

  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (d[(y * w + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    return { canvas: work, width: w, height: h };
  }
  const pad = Math.max(2, Math.round(Math.max(maxX - minX, maxY - minY) * 0.02));
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);
  const trimmed = document.createElement("canvas");
  trimmed.width = sw;
  trimmed.height = sh;
  const tctx = trimmed.getContext("2d");
  if (tctx) tctx.drawImage(work, sx, sy, sw, sh, 0, 0, sw, sh);
  return { canvas: trimmed, width: sw, height: sh };
}

/** Build either a horizontally mirrored color back or a crisp dark silhouette back (for facing clarity). */
function createBackArt(art: HTMLCanvasElement, style: BackStyle): HTMLCanvasElement {
  const w = art.width;
  const h = art.height;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return art;
  ctx.translate(w, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(art, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  if (style === "silhouette") {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a > 12) {
        // Subtle dark slate tint retaining faint tonal shading so the back still reads as a detailed figure
        const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
        d[i] = Math.round(28 + lum * 32);
        d[i + 1] = Math.round(33 + lum * 36);
        d[i + 2] = Math.round(44 + lum * 42);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  return c;
}

export interface MiniDimensionsMm {
  cardWidthMm: number;
  artAreaHeightMm: number;
  baseTabHeightMm: number;
  totalStripHeightMm: number;
}

/** Exact physical mm dimensions of one unfolded paper miniature strip (base + front + top fold + back + base). */
export function computeMiniDimensions(art: TrimmedArt, config: PaperMiniConfig): MiniDimensionsMm {
  const spec = MINI_SCALES[config.scale];
  const aspect = art.width / Math.max(1, art.height);
  const drawHeightMm = spec.artHeightMm;
  const naturalWidthMm = drawHeightMm * aspect;
  // Width is at least the grid base width, or wider if the character pose/weapon extends wider (capped neatly)
  const cardWidthMm = Math.max(spec.baseWidthMm, Math.min(spec.baseWidthMm * 1.45, naturalWidthMm + config.borderMm * 2));
  const artAreaHeightMm = drawHeightMm + config.borderMm * 2;
  const baseTabHeightMm = config.baseType === "tent" ? Math.max(10, spec.baseWidthMm * 0.48) : 6;
  const totalStripHeightMm = (artAreaHeightMm + baseTabHeightMm) * 2;
  return { cardWidthMm, artAreaHeightMm, baseTabHeightMm, totalStripHeightMm };
}

/** Render a single unfolded paper-mini strip (front bottom half + flipped back top half + fold tabs) onto a canvas. */
export function renderPaperMiniStripCanvas(
  art: TrimmedArt,
  config: PaperMiniConfig,
  unitIndex?: number,
  pxPerMm = 11.811, // 300 DPI default
): HTMLCanvasElement {
  const dims = computeMiniDimensions(art, config);
  const wPx = Math.max(64, Math.round(dims.cardWidthMm * pxPerMm));
  const hPx = Math.max(128, Math.round(dims.totalStripHeightMm * pxPerMm));
  const basePx = Math.round(dims.baseTabHeightMm * pxPerMm);
  const artBoxPx = Math.round(dims.artAreaHeightMm * pxPerMm);
  const foldY = basePx + artBoxPx;

  const canvas = document.createElement("canvas");
  canvas.width = wPx;
  canvas.height = hPx;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // Clean white cardstock background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, wPx, hPx);

  // Subtle floor shading band behind feet (grounding shadow on both sides)
  const padPx = config.borderMm * pxPerMm;
  const availW = wPx - padPx * 2;
  const availH = artBoxPx - padPx * 2;
  const fitScale = Math.min(availW / Math.max(1, art.width), availH / Math.max(1, art.height));
  const dw = art.width * fitScale;
  const dh = art.height * fitScale;
  const dx = (wPx - dw) / 2;

  // Top half: BACK (rotated 180 deg so heads meet at the top fold crease)
  const backCanvas = createBackArt(art.canvas, config.backStyle);
  ctx.save();
  ctx.translate(wPx / 2, foldY / 2 + basePx / 2);
  ctx.rotate(Math.PI);
  // Draw relative to rotated half: feet near top tab, head near center fold
  const backDy = -(artBoxPx / 2) + (artBoxPx - padPx - dh);
  ctx.fillStyle = "rgba(15, 23, 42, 0.10)";
  ctx.beginPath();
  ctx.ellipse(0, backDy + dh - 2, dw * 0.34, Math.max(2, pxPerMm * 0.9), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(backCanvas, -dw / 2, backDy, dw, dh);
  ctx.restore();

  // Bottom half: FRONT (upright, head near center fold, feet near bottom base fold)
  const frontDy = foldY + (artBoxPx - padPx - dh);
  ctx.fillStyle = "rgba(15, 23, 42, 0.11)";
  ctx.beginPath();
  ctx.ellipse(wPx / 2, frontDy + dh - 2, dw * 0.36, Math.max(2, pxPerMm * 1.0), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.drawImage(art.canvas, dx, frontDy, dw, dh);

  // Base fold tabs (top & bottom)
  ctx.fillStyle = "#18181b";
  ctx.fillRect(0, 0, wPx, basePx);
  ctx.fillRect(0, hPx - basePx, wPx, basePx);

  // Unit number / label on both base tabs
  const badgeText = [
    config.label.trim().slice(0, 14),
    config.numberUnits && unitIndex !== undefined ? `#${unitIndex}` : "",
  ].filter(Boolean).join(" ") || MINI_SCALES[config.scale].gridLabel.split(" ")[0];

  ctx.fillStyle = "#f4f4f5";
  const fontPx = Math.max(10, Math.round(Math.min(basePx * 0.44, wPx * 0.14)));
  ctx.font = `700 ${fontPx}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(badgeText, wPx / 2, hPx - basePx / 2, wPx - 8);

  ctx.save();
  ctx.translate(wPx / 2, basePx / 2);
  ctx.rotate(Math.PI);
  ctx.fillText(badgeText, 0, 0, wPx - 8);
  ctx.restore();

  // Fold crease lines (cyan/slate dashed)
  ctx.save();
  ctx.strokeStyle = "#64748b";
  ctx.lineWidth = Math.max(1, pxPerMm * 0.2);
  ctx.setLineDash([Math.max(4, pxPerMm * 1.4), Math.max(3, pxPerMm * 1.0)]);
  // Center top-of-head fold
  ctx.beginPath();
  ctx.moveTo(0, foldY);
  ctx.lineTo(wPx, foldY);
  ctx.stroke();
  // Base tab fold creases
  ctx.strokeStyle = "#94a3b8";
  ctx.beginPath();
  ctx.moveTo(0, basePx);
  ctx.lineTo(wPx, basePx);
  ctx.moveTo(0, hPx - basePx);
  ctx.lineTo(wPx, hPx - basePx);
  ctx.stroke();
  ctx.restore();

  // Crisp outer cut border
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = Math.max(1.5, pxPerMm * 0.25);
  ctx.strokeRect(ctx.lineWidth / 2, ctx.lineWidth / 2, wPx - ctx.lineWidth, hPx - ctx.lineWidth);

  return canvas;
}

const RING_PALETTES: Record<Exclude<TokenRingStyle, "none">, { outer: string; mid: string; inner: string; bgTop: string; bgBot: string }> = {
  gold: { outer: "#784c0c", mid: "#f5c542", inner: "#fff2b2", bgTop: "#1e293b", bgBot: "#0f172a" },
  silver: { outer: "#334155", mid: "#cbd5e1", inner: "#f8fafc", bgTop: "#1e293b", bgBot: "#090d16" },
  obsidian: { outer: "#09090b", mid: "#3f3f46", inner: "#a1a1aa", bgTop: "#18181b", bgBot: "#09090b" },
  crimson: { outer: "#450a0a", mid: "#dc2626", inner: "#fca5a5", bgTop: "#271014", bgBot: "#0f0709" },
  emerald: { outer: "#064e3b", mid: "#10b981", inner: "#a7f3d0", bgTop: "#0c241d", bgBot: "#07120f" },
};

/** Render a transparent circular VTT token (Roll20, Foundry VTT, Owlbear Rodeo, Cocofolia). */
export function renderVttTokenCanvas(
  art: TrimmedArt,
  config: PaperMiniConfig,
  sizePx = 512,
): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = sizePx;
  c.height = sizePx;
  const ctx = c.getContext("2d");
  if (!ctx) return c;

  const cx = sizePx / 2;
  const cy = sizePx / 2;
  const ringR = config.popOutToken ? sizePx * 0.44 : sizePx * 0.47;
  const ringThick = config.ringStyle === "none" ? 0 : sizePx * 0.055;
  const innerR = ringR - ringThick * 0.5;

  // Focus upper torso & face for readable tabletop VTT tokens
  const cropH = Math.min(art.height, Math.round(art.height * 0.72));
  const artRatio = art.width / Math.max(1, cropH);

  // 1. Inner circular backdrop
  if (config.ringStyle !== "none") {
    const pal = RING_PALETTES[config.ringStyle];
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy - innerR * 0.3, innerR * 0.1, cx, cy, innerR);
    grad.addColorStop(0, pal.bgTop);
    grad.addColorStop(1, pal.bgBot);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.restore();
  }

  // 2. Character portrait clipped inside the ring (or popping out the top arc!)
  const drawSizeH = config.popOutToken ? ringR * 2.18 : innerR * 2.08;
  const drawSizeW = drawSizeH * artRatio;
  const drawX = cx - drawSizeW / 2;
  const drawY = config.popOutToken ? cy - ringR * 1.12 : cy - innerR * 0.96;

  // Clip bottom half strictly inside inner circle, allow top half to pop out when enabled
  ctx.save();
  ctx.beginPath();
  if (config.popOutToken) {
    ctx.arc(cx, cy, innerR, 0, Math.PI, false); // bottom semicircle
    ctx.lineTo(0, cy);
    ctx.lineTo(0, 0);
    ctx.lineTo(sizePx, 0);
    ctx.lineTo(sizePx, cy);
    ctx.closePath();
  } else {
    ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
    ctx.closePath();
  }
  ctx.clip();
  ctx.drawImage(art.canvas, 0, 0, art.width, cropH, drawX, drawY, drawSizeW, drawSizeH);
  ctx.restore();

  // 3. Beveled metallic ring border
  if (config.ringStyle !== "none") {
    const pal = RING_PALETTES[config.ringStyle];
    ctx.save();
    const rGrad = ctx.createLinearGradient(cx - ringR, cy - ringR, cx + ringR, cy + ringR);
    rGrad.addColorStop(0, pal.inner);
    rGrad.addColorStop(0.45, pal.mid);
    rGrad.addColorStop(1, pal.outer);
    ctx.strokeStyle = rGrad;
    ctx.lineWidth = ringThick;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR - ringThick * 0.5 + 1, 0, Math.PI * 2);
    ctx.stroke();

    // Fine outer + inner hairline highlight
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = Math.max(1.5, sizePx * 0.004);
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Redraw top pop-out silhouette ABOVE the top arc of the ring for crisp 3D depth!
    if (config.popOutToken) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, sizePx, cy);
      ctx.clip();
      ctx.drawImage(art.canvas, 0, 0, art.width, cropH, drawX, drawY, drawSizeW, drawSizeH);
      ctx.restore();
    }
  }

  return c;
}

/** Encode a canvas into JPEG bytes for compact 300 DPI PDF embedding. */
async function canvasToBytes(canvas: HTMLCanvasElement, mime: "image/png" | "image/jpeg" | "image/webp", quality = 0.92): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Canvas export failed"))), mime, quality);
  });
  return new Uint8Array(await blob.arrayBuffer());
}

/** Pure-TypeScript multi-page 1:1 physical mm PDF writer with embedded 300 DPI standee strips + 50 mm scale bar. */
export async function generatePaperMiniPdf(art: TrimmedArt, config: PaperMiniConfig): Promise<Uint8Array> {
  const pageWmm = config.paper === "a4" ? 210 : 215.9;
  const pageHmm = config.paper === "a4" ? 297 : 279.4;
  const marginMm = 12;
  const headerMm = 14;
  const gapMm = 5;

  const dims = computeMiniDimensions(art, config);
  const copies = Math.max(1, Math.min(12, Math.round(config.copies)));

  const usableW = pageWmm - marginMm * 2;
  const usableH = pageHmm - marginMm * 2 - headerMm;
  const cols = Math.max(1, Math.floor((usableW + gapMm) / (dims.cardWidthMm + gapMm)));
  const rows = Math.max(1, Math.floor((usableH + gapMm) / (dims.totalStripHeightMm + gapMm)));
  const perPage = Math.max(1, cols * rows);
  const pageCount = Math.ceil(copies / perPage);

  // Pre-render unique strip JPEGs (1 if unnumbered, up to copies if numbered)
  const strips: { jpg: Uint8Array; wPx: number; hPx: number }[] = [];
  const uniqueCount = config.numberUnits ? copies : 1;
  for (let i = 0; i < uniqueCount; i++) {
    const stripCanvas = renderPaperMiniStripCanvas(art, config, config.numberUnits ? i + 1 : undefined, 11.811);
    const jpg = await canvasToBytes(stripCanvas, "image/jpeg", 0.92);
    strips.push({ jpg, wPx: stripCanvas.width, hPx: stripCanvas.height });
  }

  // Build PDF 1.4 objects
  const chunks: (string | Uint8Array)[] = [];
  const offsets: number[] = [0];
  let bytePos = 0;
  const pushStr = (s: string) => {
    chunks.push(s);
    bytePos += s.length;
  };
  const pushBin = (b: Uint8Array) => {
    chunks.push(b);
    bytePos += b.length;
  };

  pushStr("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n");

  const startObj = (id: number) => {
    offsets[id] = bytePos;
    pushStr(`${id} 0 obj\n`);
  };
  const endObj = () => pushStr("endobj\n");

  // IDs: 1=Catalog, 2=Pages, 3=Font Helvetica, 4..(4+uniqueCount-1)=Image XObjects, then Page+Content pairs
  const firstImgId = 4;
  const firstPageId = firstImgId + uniqueCount;
  const pageIds: number[] = [];
  for (let p = 0; p < pageCount; p++) pageIds.push(firstPageId + p * 2);

  startObj(1);
  pushStr("<< /Type /Catalog /Pages 2 0 R >>\n");
  endObj();

  startObj(2);
  pushStr(`<< /Type /Pages /Count ${pageCount} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>\n`);
  endObj();

  startObj(3);
  pushStr("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\n");
  endObj();

  // Image XObjects
  for (let i = 0; i < uniqueCount; i++) {
    const st = strips[i];
    startObj(firstImgId + i);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${st.wPx} /Height ${st.hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${st.jpg.length} >>\nstream\n`,
    );
    pushBin(st.jpg);
    pushStr("\nendstream\n");
    endObj();
  }

  const pageWpt = (pageWmm * PT_PER_MM).toFixed(2);
  const pageHpt = (pageHmm * PT_PER_MM).toFixed(2);
  const safeAscii = (s: string) => s.replace(/[^\x20-\x7E]/g, "").replace(/[()\\]/g, "");
  const spec = MINI_SCALES[config.scale];

  for (let p = 0; p < pageCount; p++) {
    const pageId = pageIds[p];
    const contentId = pageId + 1;

    const ops: string[] = [];
    // Header text
    const titleStr = safeAscii(
      `Almighty Tabletop Paper Miniatures | ${spec.gridLabel} | ${copies}x | Print at 100% Actual Size (Page ${p + 1}/${pageCount})`,
    );
    const topYpt = (pageHmm - marginMm - 3) * PT_PER_MM;
    ops.push("BT /F1 9 Tf 0.15 0.15 0.15 rg");
    ops.push(`${(marginMm * PT_PER_MM).toFixed(2)} ${topYpt.toFixed(2)} Td (${titleStr}) Tj ET`);

    // 50 mm scale calibration bar on top right
    const barWpt = 50 * PT_PER_MM;
    const barXpt = (pageWmm - marginMm - 50) * PT_PER_MM;
    const barYpt = (pageHmm - marginMm - 5) * PT_PER_MM;
    ops.push("0.1 0.1 0.1 RG 0.8 w");
    ops.push(`${barXpt.toFixed(2)} ${barYpt.toFixed(2)} m ${(barXpt + barWpt).toFixed(2)} ${barYpt.toFixed(2)} l S`);
    ops.push(`${barXpt.toFixed(2)} ${(barYpt - 2.5).toFixed(2)} m ${barXpt.toFixed(2)} ${(barYpt + 2.5).toFixed(2)} l S`);
    ops.push(`${(barXpt + barWpt).toFixed(2)} ${(barYpt - 2.5).toFixed(2)} m ${(barXpt + barWpt).toFixed(2)} ${(barYpt + 2.5).toFixed(2)} l S`);
    ops.push(`BT /F1 7 Tf 0.25 0.25 0.25 rg ${(barXpt + barWpt / 2 - 28).toFixed(2)} ${(barYpt + 3.5).toFixed(2)} Td (50 mm scale check) Tj ET`);

    // Place paper mini strips in grid
    const startIdx = p * perPage;
    const endIdx = Math.min(copies, startIdx + perPage);
    const imgNames = new Set<number>();

    for (let idx = startIdx; idx < endIdx; idx++) {
      const slot = idx - startIdx;
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const xMm = marginMm + col * (dims.cardWidthMm + gapMm);
      const topOfMiniMm = marginMm + headerMm + row * (dims.totalStripHeightMm + gapMm);
      const yPdfMm = pageHmm - topOfMiniMm - dims.totalStripHeightMm;

      const xPt = (xMm * PT_PER_MM).toFixed(2);
      const yPt = (yPdfMm * PT_PER_MM).toFixed(2);
      const wPt = (dims.cardWidthMm * PT_PER_MM).toFixed(2);
      const hPt = (dims.totalStripHeightMm * PT_PER_MM).toFixed(2);

      const imgSlot = config.numberUnits ? idx : 0;
      imgNames.add(imgSlot);
      ops.push(`q ${wPt} 0 0 ${hPt} ${xPt} ${yPt} cm /Im${imgSlot} Do Q`);
    }

    const contentStr = ops.join("\n") + "\n";
    const xobjDict = Array.from(imgNames)
      .map((i) => `/Im${i} ${firstImgId + i} 0 R`)
      .join(" ");

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWpt} ${pageHpt}] /Resources << /Font << /F1 3 0 R >> /XObject << ${xobjDict} >> >> /Contents ${contentId} 0 R >>\n`,
    );
    endObj();

    startObj(contentId);
    pushStr(`<< /Length ${contentStr.length} >>\nstream\n${contentStr}endstream\n`);
    endObj();
  }

  const xrefPos = bytePos;
  const totalObjs = firstPageId + pageCount * 2;
  pushStr(`xref\n0 ${totalObjs}\n0000000000 65535 f \n`);
  for (let i = 1; i < totalObjs; i++) {
    pushStr(`${String(offsets[i] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  // Concatenate into single Uint8Array
  const out = new Uint8Array(bytePos);
  let cursor = 0;
  for (const ch of chunks) {
    if (typeof ch === "string") {
      for (let i = 0; i < ch.length; i++) out[cursor++] = ch.charCodeAt(i);
    } else {
      out.set(ch, cursor);
      cursor += ch.length;
    }
  }
  return out;
}

/** Package 1:1 printable PDF, Roll20/Foundry/Cocofolia VTT tokens (512px & 1024px PNG + WebP), and cutout PNG into one ZIP. */
export async function buildPaperMiniZip(art: TrimmedArt, config: PaperMiniConfig, baseName = "paper-mini"): Promise<Uint8Array> {
  const safe = (baseName.toLowerCase().replace(/[^a-z0-9-_]+/g, "-").replace(/^-|-$/g, "") || "paper-mini").slice(0, 40);
  const pdfBytes = await generatePaperMiniPdf(art, config);
  const tok512 = renderVttTokenCanvas(art, config, 512);
  const tok1024 = renderVttTokenCanvas(art, config, 1024);

  const [png512, png1024, webp512, cutoutPng] = await Promise.all([
    canvasToBytes(tok512, "image/png"),
    canvasToBytes(tok1024, "image/png"),
    canvasToBytes(tok512, "image/webp", 0.92).catch(() => canvasToBytes(tok512, "image/png")),
    canvasToBytes(art.canvas, "image/png"),
  ]);

  const spec = MINI_SCALES[config.scale];
  const readme = [
    `Almighty Tabletop Paper Miniature & VTT Token Pack (${safe})`,
    `============================================================`,
    `Scale: ${spec.gridLabel}`,
    `Paper: ${config.paper.toUpperCase()} (${config.copies}x copies, numbered: ${config.numberUnits ? "yes" : "no"})`,
    `Back style: ${config.backStyle === "silhouette" ? "Dark silhouette (facing-clear)" : "Full-color mirrored"}`,
    `Base type: ${config.baseType === "tent" ? "Foldable tent tabs (no plastic base required)" : "Flat strip for 1-inch plastic bases / clips"}`,
    ``,
    `FILES INCLUDED:`,
    `  01-${safe}-sheet-1to1.pdf       - Print at 100% / Actual Size on 180-250 gsm cardstock. Verify the 50 mm bar.`,
    `  02-${safe}-vtt-token-512px.png  - Transparent VTT token for Roll20, Owlbear Rodeo & Cocofolia.`,
    `  03-${safe}-vtt-token-1024px.png - High-resolution token for Foundry VTT & print journals.`,
    `  04-${safe}-vtt-token-512px.webp - Lightweight WebP token for Foundry VTT & web tabletops.`,
    `  05-${safe}-cutout-sprite.png    - Transparent full-body standing figure (Cocofolia / VTT handouts).`,
    ``,
    `ASSEMBLY:`,
    `  1. Print the PDF at 100% Actual Size on 180-250 gsm matte cardstock.`,
    `  2. Cut along the solid outer black rectangle.`,
    `  3. Score and fold along the dashed top crease so front and back meet.`,
    `  4. Glue front and back together, then fold the bottom tabs outward (or slip into a 1-inch plastic standee base).`,
  ].join("\n");

  return zipSync({
    [`01-${safe}-sheet-1to1.pdf`]: [pdfBytes, { level: 0 }],
    [`02-${safe}-vtt-token-512px.png`]: [png512, { level: 0 }],
    [`03-${safe}-vtt-token-1024px.png`]: [png1024, { level: 0 }],
    [`04-${safe}-vtt-token-512px.webp`]: [webp512, { level: 0 }],
    [`05-${safe}-cutout-sprite.png`]: [cutoutPng, { level: 0 }],
    "README.txt": strToU8(readme),
  });
}
