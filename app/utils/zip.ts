import JSZip from "jszip";

export interface ZipEntry {
  index: number;
  path: string;
  name: string;
  size: number;
  blob: Blob;
  /** Small PNG data URL for images, or null. */
  thumb: string | null;
}

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
  gif: "image/gif",
};

function thumbnail(blob: Blob, ext: string, max = 160): Promise<string | null> {
  const type = IMAGE_TYPES[ext];
  if (!type) return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([blob], { type }));
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || max;
      const h = img.naturalHeight || max;
      const scale = Math.min(1, max / Math.max(w, h));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

export async function readZip(file: File): Promise<ZipEntry[]> {
  const zip = await JSZip.loadAsync(file);
  const out: ZipEntry[] = [];
  const entries = Object.values(zip.files).filter(
    (e) => !e.dir && !e.name.startsWith("__MACOSX/") && !/(^|\/)\.[^/]+$/.test(e.name) && !e.name.endsWith("Thumbs.db"),
  );
  for (const e of entries) {
    const blob = await e.async("blob");
    const name = e.name.split("/").pop()!;
    out.push({ index: out.length, path: e.name, name, size: blob.size, blob, thumb: await thumbnail(blob, extOf(name)) });
  }
  return out;
}
