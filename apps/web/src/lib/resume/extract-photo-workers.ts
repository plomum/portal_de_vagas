import "server-only";

// Workers replacement for extract-photo.ts: portrait extraction needs
// sharp/libvips, which cannot load in Workers (node:module +
// import.meta.url undefined in additional modules). Best-effort feature:
// return null, exactly as the Node version does when nothing qualifies.
export const MIN_PHOTO_PIXELS = 96;
export const MIN_ASPECT = 0.6;
export const MAX_ASPECT = 1.5;
export const MAX_PAGE_COVERAGE = 0.4;
export const MIN_PLACED_POINTS = 28;
export const MIN_STDEV = 12;
export const OUTPUT_SIZE = 512;

export type ResumePhoto = {
  buffer: Buffer;
  contentType: "image/webp";
  extension: "webp";
  width: number;
  height: number;
};

export function isPlausiblePortraitShape(candidate: {
  width: number;
  height: number;
  placed: { width: number; height: number } | null;
  coverage: number | null;
}): boolean {
  const { width, height, placed, coverage } = candidate;
  if (width < MIN_PHOTO_PIXELS || height < MIN_PHOTO_PIXELS) return false;
  if (width * height > 25_000_000) return false;
  const aspect = width / height;
  if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) return false;
  if (coverage !== null && coverage > MAX_PAGE_COVERAGE) return false;
  if (placed) {
    if (placed.width < MIN_PLACED_POINTS || placed.height < MIN_PLACED_POINTS) return false;
    const placedAspect = placed.width / placed.height;
    if (placedAspect < MIN_ASPECT || placedAspect > MAX_ASPECT) return false;
  }
  return true;
}

export async function extractResumePhoto(_input: {
  buffer: Buffer;
  mimeType?: string | null;
}): Promise<ResumePhoto | null> {
  return null;
}
