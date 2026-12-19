// Structured observability for the Workers entry. One JSON object per line so
// Workers Logs can index every field. Never log secrets, tokens, emails,
// names, IPs, query strings, bodies, or candidate data: route templates and
// error names only.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const LONG_ID = /\b[a-z0-9_-]{24,}\b/gi;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

/** Collapse dynamic segments so logs group by route, not by record. */
export function routeTemplate(pathname) {
  return pathname
    .replace(UUID, ":id")
    .split("/")
    .map((segment) => (/^\d+$/.test(segment) || segment.length >= 24 ? ":id" : segment))
    .join("/") || "/";
}

function safeMessage(error) {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  return raw.replace(EMAIL, "[email]").replace(UUID, "[id]").replace(LONG_ID, "[id]").slice(0, 300);
}

export function logEvent(level, event, fields = {}) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    service: "people-plomum",
    ...fields,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function logError(event, error, fields = {}) {
  logEvent("error", event, {
    ...fields,
    error_name: error instanceof Error ? error.name : "Error",
    error_message: safeMessage(error),
  });
}

export function requestId(request) {
  return request.headers.get("cf-ray") || crypto.randomUUID();
}
