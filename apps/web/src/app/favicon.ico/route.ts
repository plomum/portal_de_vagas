import { faviconIcoResponse } from "@/lib/plomum-favicon";

export const dynamic = "force-static";

export function GET() {
  return faviconIcoResponse();
}
