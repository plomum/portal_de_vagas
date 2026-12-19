// Workers stub for sharp: the native module loads via node:module
// createRequire(import.meta.url), which is undefined in additional
// modules, and its libvips binary cannot run in Workers anyway.
// Image work goes through the HARLY_IMAGES binding
// (src/lib/image-processor-workers.ts). Anything still importing sharp
// gets a clear, catchable error instead of crashing the handler.
function unavailable(): never {
  throw new Error("sharp is unavailable in Workers; use the HARLY_IMAGES binding.");
}
const sharp = Object.assign(unavailable, {
  strategy: { attention: 17, entropy: 16 },
  cache: unavailable,
  concurrency: unavailable,
  counters: unavailable,
  format: {},
  versions: {},
});
export default sharp;
