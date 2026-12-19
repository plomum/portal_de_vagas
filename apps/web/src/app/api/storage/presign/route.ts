import { NextResponse, type NextRequest } from "next/server";

import { auth } from "@/lib/auth";
import { getWorkspaceContextOrNull } from "@/features/workspaces/context";
import {
  createImageStorageKey,
  createResumeStorageKey,
  imageUploadRequestSchema,
  resumeUploadRequestSchema,
} from "@/lib/storage-validation";
import { storage, storageProvider } from "@/lib/storage";
import { privateResumeFileUrl } from "@/lib/resume/storage-key";
import {
  appendStorageUploadIntent,
  createStorageUploadIntent,
} from "@/lib/storage-upload-intent";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({
    headers: request.headers,
  });

  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const context = await getWorkspaceContextOrNull();
  if (!context) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await request.json()) as { kind?: unknown };
  const kind = body?.kind === "image" ? "image" : "resume";

  const schema =
    kind === "image" ? imageUploadRequestSchema : resumeUploadRequestSchema;
  const parsed = schema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid upload request." },
      { status: 400 },
    );
  }

  const key =
    kind === "image"
      ? createImageStorageKey(context.organization.id, parsed.data.filename)
      : createResumeStorageKey(context.organization.id, parsed.data.filename);

  const intent = createStorageUploadIntent({
    workspaceId: context.organization.id,
    key,
    contentType: parsed.data.contentType,
    contentLength: parsed.data.contentLength,
    expiresAt: Date.now() + 10 * 60_000,
  });

  if (kind === "image") {
    // Logos/banners/avatars upload through this Worker, same origin. A
    // direct browser PUT to R2 depends on bucket CORS (and a public bucket
    // domain for the resulting URL), neither of which the private
    // people-plomum-files bucket has — uploads died in the browser before
    // reaching any handler. The Worker writes to R2 server-side and serves
    // the image back from /api/storage/image.
    const uploadUrl = appendStorageUploadIntent(
      `/api/storage/upload?key=${encodeURIComponent(key)}`,
      intent,
    );
    return NextResponse.json({
      uploadUrl,
      fileUrl: `/api/storage/image?key=${encodeURIComponent(key)}`,
      key,
    });
  }

  const result = await storage.getPresignedUploadUrl({
    key,
    contentType: parsed.data.contentType,
    contentLength: parsed.data.contentLength,
  });
  return NextResponse.json({
    ...result,
    fileUrl: privateResumeFileUrl(key),
    uploadUrl:
      storageProvider === "local"
        ? appendStorageUploadIntent(result.uploadUrl, intent)
        : result.uploadUrl,
    key,
  });
}
