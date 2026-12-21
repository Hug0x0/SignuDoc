import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { getDb } from "@/lib/db/connection";
import { logRouteError } from "@/lib/security/logging";
import {
  applyPublicLinkRateLimit,
  buildRateLimitKey,
} from "@/lib/security/route-controls";
import {
  getClientIpAddress,
  getRequestUserAgent,
} from "@/lib/security/request";
import {
  recordSignerPhoto,
  SigningAccessError,
  SigningMutationError,
  SigningVerificationRequiredError,
} from "@/lib/signing";
import {
  verificationRequiredResponse,
  verifiedMethodsForRequest,
} from "@/lib/signing-route";

type PhotoRouteContext = {
  params: Promise<{
    token: string;
  }>;
};

const NO_STORE = { "cache-control": "private, no-store" };

// The live photo a signer takes of themselves when the sender asked for
// one (issue #354). Only ever received here: the photo is never sent back
// to the signer, the sender's browser or the API.
export async function POST(request: Request, context: PhotoRouteContext) {
  const { token } = await context.params;
  const rateLimitResponse = await applyPublicLinkRateLimit({
    category: "signing_photo",
    key: buildRateLimitKey([
      "signing-photo",
      token,
      getClientIpAddress(request.headers) ?? "unknown",
    ]),
    limit: 20,
    message: "Several photos were taken already. Wait a few minutes.",
    request,
    windowMs: 10 * 60 * 1000,
  });

  if (rateLimitResponse) {
    return rateLimitResponse;
  }

  try {
    return NextResponse.json(
      await recordSignerPhoto(token, await request.json().catch(() => null), {
        database: getDb(),
        requestMeta: {
          ipAddress: getClientIpAddress(request.headers),
          userAgent: getRequestUserAgent(request.headers),
        },
        verifiedMethods: verifiedMethodsForRequest(token, request),
      }),
      { headers: NO_STORE },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: "Take the photo again: it did not arrive whole." },
        { headers: NO_STORE, status: 400 },
      );
    }

    if (error instanceof SigningVerificationRequiredError) {
      return verificationRequiredResponse(error);
    }

    if (error instanceof SigningMutationError) {
      return NextResponse.json(
        { error: error.message },
        { headers: NO_STORE, status: error.statusCode },
      );
    }

    if (error instanceof SigningAccessError) {
      return NextResponse.json(
        { error: error.message, state: error.state },
        { headers: NO_STORE, status: error.statusCode },
      );
    }

    logRouteError(error, {
      category: "signing_photo_failure",
      ipAddress: getClientIpAddress(request.headers),
      message: "Unexpected failure while saving a signer photo.",
      path: request.url,
    });

    return NextResponse.json(
      { error: "Your photo could not be saved right now." },
      { headers: NO_STORE, status: 500 },
    );
  }
}
