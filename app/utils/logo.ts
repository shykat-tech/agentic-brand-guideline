export interface LogoInfo {
  url: string;
  path: string;
  tag: string | null;
  /** True when the file itself has a transparent background. */
  transparent: boolean;
  /** For a file with a solid background: that background color (cut out in `cutout`). */
  bg: string | null;
  /** Average color of the logo itself. */
  ink: string;
  /** Width / height of the visible logo. */
  aspect: number;
  /** The logo cropped to its edges on a transparent background, in its original colors (PNG data URL). */
  cutout: string;
}

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Couldn't load ${url}`));
    img.src = url;
  });
}

const MAX_SIDE = 2000;

/**
 * Reads a logo file: is its background transparent, what color is it, where are its edges.
 * A solid background (e.g. a PNG exported on cream) is cut out so the logo can sit on any tile.
 * The logo's own pixels keep their colors; edge pixels are un-mixed from the old background.
 */
export async function analyzeLogo(url: string, path: string, tag: string | null): Promise<LogoInfo | null> {
  try {
    const img = await load(url);
    const nw = img.naturalWidth || 800;
    const nh = img.naturalHeight || 800;
    const scale = Math.min(1, MAX_SIDE / Math.max(nw, nh));
    const w = Math.max(1, Math.round(nw * scale));
    const h = Math.max(1, Math.round(nh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h);
    const px = data.data;

    const corner = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      return [px[i]!, px[i + 1]!, px[i + 2]!, px[i + 3]!];
    };
    const corners = [corner(0, 0), corner(w - 1, 0), corner(0, h - 1), corner(w - 1, h - 1)];
    const transparent = corners.every((c) => c[3]! < 20);
    const bg: RGB | null = transparent ? null : ([0, 1, 2].map((k) => corners.reduce((s, c) => s + c[k]!, 0) / 4) as RGB);

    // Cut out the background and find the logo's edges.
    let minX = w, minY = h, maxX = -1, maxY = -1, n = 0;
    const sum = [0, 0, 0];
    for (let i = 0; i < px.length; i += 4) {
      let a = px[i + 3]! / 255;
      if (bg) {
        const d = colorDistance([px[i]!, px[i + 1]!, px[i + 2]!], bg);
        const k = Math.min(1, Math.max(0, (d - 10) / 60));
        if (k > 0 && k < 1) {
          // Edge pixel: recover the logo color it was blended from.
          for (let c = 0; c < 3; c++) px[i + c] = Math.min(255, Math.max(0, (px[i + c]! - bg[c]! * (1 - k)) / k));
        }
        a *= k;
        px[i + 3] = Math.round(a * 255);
      }
      if (a < 0.5) continue;
      const p = i / 4;
      const x = p % w;
      const y = (p - x) / w;
      n++;
      sum[0]! += px[i]!; sum[1]! += px[i + 1]!; sum[2]! += px[i + 2]!;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
    if (!n) return null;
    ctx.putImageData(data, 0, 0);

    const cw = maxX - minX + 1;
    const ch = maxY - minY + 1;
    const out = document.createElement("canvas");
    out.width = cw;
    out.height = ch;
    out.getContext("2d")!.drawImage(canvas, minX, minY, cw, ch, 0, 0, cw, ch);

    return {
      url,
      path,
      tag,
      transparent,
      bg: bg ? rgbToHex(bg) : null,
      ink: rgbToHex(sum.map((v) => v / n) as RGB),
      aspect: cw / ch,
      cutout: out.toDataURL("image/png"),
    };
  } catch {
    return null;
  }
}

const tintCache = new Map<string, Promise<string>>();

/** A one-color version of the logo (same shape, every pixel in `hex`). */
export function tintLogo(logo: LogoInfo, hex: string): Promise<string> {
  const key = `${logo.path}|${hex}`;
  if (!tintCache.has(key)) {
    tintCache.set(
      key,
      load(logo.cutout).then((img) => {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        ctx.globalCompositeOperation = "source-in";
        ctx.fillStyle = hex;
        ctx.fillRect(0, 0, c.width, c.height);
        return c.toDataURL("image/png");
      }),
    );
  }
  return tintCache.get(key)!;
}

/** The preferred logo file for a light or dark background. */
export function preferLogo(logos: LogoInfo[], dark: boolean): LogoInfo | null {
  const order = dark ? ["reversed", "primary", "mono", "secondary", "mark"] : ["primary", "mono", "secondary", "mark", "reversed"];
  const rank = (l: LogoInfo) => {
    const i = order.indexOf(l.tag ?? "");
    return i < 0 ? order.length : i;
  };
  return [...logos].sort((a, b) => rank(a) - rank(b))[0] ?? null;
}
