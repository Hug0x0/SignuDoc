import { NextResponse } from "next/server";

import { requireVerifiedSenderSession } from "@/lib/auth/route-session";
import { getDb } from "@/lib/db/connection";
import { resolveEnvelopeViewerAccess } from "@/lib/envelope-access";
import { logRouteError } from "@/lib/security/logging";
import { getClientIpAddress, getRequestPathname } from "@/lib/security/request";
import {
  createStorageService,
  StorageObjectNotFoundError,
} from "@/lib/services/storage";
import { recordSystemAuditEvent } from "@/lib/services/system-audit";
import { findSignerPhotoForOwner } from "@/lib/signer-photo";

type SignerPhotoRouteContext = {
  params: Promise<{
    id: string;
    signerId: string;
  }>;
};

const privateNoStore = { "cache-control": "private, no-store" };

// The photo a signer took of themselves before signing, when the sender
// asked for one (issue #354). For the people who can see the envelope: its
// sender, and once sent, a teammate or an administrator, whose viewing is
// put on record. It is personal data, so it is never cached and never
// served to anyone else, nor through the public API.
export async function GET(request: Request, context: SignerPhotoRouteContext) {
  const sessionResult = await requireVerifiedSenderSession(request);

  if (sessionResult instanceof Response) {
    return sessionResult;
  }

  const { id, signerId } = await context.params;

  try {
    const access = await resolveEnvelopeViewerAccess(
      sessionResult.user.id,
      id,
      getDb(),
    );
    const photo = access
      ? await findSignerPhotoForOwner(access.ownerUserId, id, signerId, getDb())
      : null;

    if (!access || !photo) {
      return NextResponse.json(
        { error: "Photo not found." },
        { headers: privateNoStore, status: 404 },
      );
    }

    if (!access.viewerIsOwner) {
      // No record, no photo.
      await recordSystemAuditEvent({
        actorEmail: sessionResult.user.email,
        actorUserId: sessionResult.user.id,
        event: "envelope_file_downloaded",
        ipAddress: getClientIpAddress(request.headers),
        metadata: {
          envelopeId: id,
          file: "signer_photo",
          ownerEmail: access.ownerEmail,
          ownerUserId: access.ownerUserId,
          signerId,
        },
        targetUserId: access.ownerUserId,
        userAgent: request.headers.get("user-agent"),
      });
    }

    const stored = await createStorageService().getObjectStream(photo.key);
    const headers = new Headers({
      ...privateNoStore,
      "content-disposition": "inline",
      // Checked as a JPEG or PNG when it was taken, and served as nothing
      // else.
      "content-security-policy": "default-src 'none'; sandbox",
      "content-type": photo.contentType,
      "x-content-type-options": "nosniff",
    });

    if (typeof stored.contentLength === "number") {
      headers.set("content-length", String(stored.contentLength));
    }

    return new Response(stored.stream, { headers, status: 200 });
  } catch (error) {
    if (error instanceof StorageObjectNotFoundError) {
      return NextResponse.json(
        { error: "Photo not found." },
        { headers: privateNoStore, status: 404 },
      );
    }

    logRouteError(error, {
      category: "signer_photo_read_failure",
      ipAddress: getClientIpAddress(request.headers),
      message: "Unexpected failure while loading a signer photo.",
      path: getRequestPathname(request),
      userId: sessionResult.user.id,
    });

    return NextResponse.json(
      { error: "Unable to load this photo." },
      { headers: privateNoStore, status: 500 },
    );
  }
}
