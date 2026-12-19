import { iconPngResponse } from "@/lib/plomum-favicon";

export const dynamic = "force-static";

export function GET(request: Request) {
  return iconPngResponse(request);
}
