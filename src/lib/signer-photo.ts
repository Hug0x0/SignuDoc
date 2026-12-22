import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

import { z } from "zod";

import { type DbExecutor, getDb, queryOne } from "./db/connection.ts";
import {
  checkBaselineJpegComplete,
  checkPngComplete,
  ImageIntegrityError,
  type ImageSize,
  isJpeg,
  isPng,
} from "./image-integrity.ts";
import { signerPhotoFaceChecks } from "./signer-photo-analysis.ts";

// The photo a signer takes of themselves before signing, when the sender
// asked for one (issue #354). Everything about the image is checked here,
// on the server, before it is stored: that it is a whole JPEG or PNG (see
// image-integrity.ts), not too big in bytes or in pixels, and not too small
// to show a face. What the image
// shows is not: the server has no face detector. What the signer's browser
// checked (signer-photo-analysis.ts) is recorded as the browser reported
// it, and the certificate says so.

/** The largest photo accepted, in bytes. A camera frame as JPEG is far less. */
export const MAX_SIGNER_PHOTO_BYTES = 1.5 * 1024 * 1024;

/** Room for the base64 of the largest photo and its data URL prefix. */
const MAX_SIGNER_PHOTO_DATA_URL_LENGTH =
  Math.ceil(MAX_SIGNER_PHOTO_BYTES / 3) * 4 + 64;

/**
 * The largest photo request body read: the data URL above plus room for
 * the JSON around it and the browser's check results. The route stops
 * reading past this, before parsing the body or checking the link.
 */
export const MAX_SIGNER_PHOTO_REQUEST_BYTES =
  MAX_SIGNER_PHOTO_DATA_URL_LENGTH + 4 * 1024;

export const MIN_SIGNER_PHOTO_SIDE = 120;
export const MAX_SIGNER_PHOTO_SIDE = 4096;
const MAX_SIGNER_PHOTO_PIXELS = 12_000_000;

export class SignerPhotoInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SignerPhotoInputError";
  }
}

export const signerPhotoRequestSchema = z.object({
  faceCheck: z.enum(signerPhotoFaceChecks),
  imageDataUrl: z.string().min(1).max(MAX_SIGNER_PHOTO_DATA_URL_LENGTH),
  motionDetected: z.boolean(),
});

export type SignerPhotoRequest = z.infer<typeof signerPhotoRequestSchema>;

export type ParsedSignerPhoto = {
  body: Uint8Array;
  contentType: "image/jpeg" | "image/png";
  extension: "jpg" | "png";
  height: number;
  sha256: string;
  width: number;
};

/**
 * Checks the photo a signer sent, as a data URL, and returns its bytes and
 * their SHA-256. Throws SignerPhotoInputError with words for the signer.
 */
export function parseSignerPhotoDataUrl(dataUrl: string): ParsedSignerPhoto {
  const match = dataUrl
    .trim()
    .match(/^data:image\/(jpeg|png);base64,([a-z0-9+/=\s]+)$/i);

  if (!match?.[1] || !match[2]) {
    throw new SignerPhotoInputError(
      "The photo must be sent as a JPEG or PNG image.",
    );
  }

  const base64Body = match[2].replace(/\s+/g, "");
  const padding = base64Body.endsWith("==")
    ? 2
    : base64Body.endsWith("=")
      ? 1
      : 0;

  if (
    Math.floor((base64Body.length * 3) / 4) - padding >
    MAX_SIGNER_PHOTO_BYTES
  ) {
    throw new SignerPhotoInputError("The photo is too large.");
  }

  const bytes = Buffer.from(base64Body, "base64");

  if (bytes.byteLength === 0) {
    throw new SignerPhotoInputError("The photo is empty.");
  }

  if (bytes.byteLength > MAX_SIGNER_PHOTO_BYTES) {
    throw new SignerPhotoInputError("The photo is too large.");
  }

  // The bytes decide what the file is, not the type the browser named, and
  // the whole picture must be there, not only a header naming its size.
  const png = isPng(bytes);
  let size: ImageSize;

  if (!png && !isJpeg(bytes)) {
    throw new SignerPhotoInputError(
      "The photo must be sent as a JPEG or PNG image.",
    );
  }

  try {
    size = png
      ? checkPngComplete(bytes, { maxPixels: MAX_SIGNER_PHOTO_PIXELS })
      : checkBaselineJpegComplete(bytes, {
          maxPixels: MAX_SIGNER_PHOTO_PIXELS,
        });
  } catch (error) {
    if (error instanceof ImageIntegrityError) {
      throw new SignerPhotoInputError(
        error.message === "Too many pixels."
          ? "The photo's size is not one a camera takes. Take it again."
          : "The photo could not be read. Take it again.",
      );
    }

    throw error;
  }

  if (
    size.width < MIN_SIGNER_PHOTO_SIDE ||
    size.height < MIN_SIGNER_PHOTO_SIDE ||
    size.width > MAX_SIGNER_PHOTO_SIDE ||
    size.height > MAX_SIGNER_PHOTO_SIDE ||
    size.width * size.height > MAX_SIGNER_PHOTO_PIXELS
  ) {
    throw new SignerPhotoInputError(
      "The photo's size is not one a camera takes. Take it again.",
    );
  }

  return {
    body: new Uint8Array(bytes),
    contentType: png ? "image/png" : "image/jpeg",
    extension: png ? "png" : "jpg",
    height: size.height,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    width: size.width,
  };
}

export type StoredSignerPhotoRef = {
  contentType: "image/jpeg" | "image/png";
  key: string;
  sha256: string;
  takenAt: number;
};

/** Where a signer's photo is stored, for the account that owns the envelope. */
export async function findSignerPhotoForOwner(
  ownerUserId: string,
  envelopeId: string,
  signerId: string,
  database: DbExecutor = getDb(),
): Promise<StoredSignerPhotoRef | null> {
  const row = await queryOne<{
    key: string;
    sha256: string;
    takenAt: number;
  }>(
    database,
    `
      SELECT
        s.photo_key AS key,
        s.photo_sha256 AS sha256,
        s.photo_taken_at AS "takenAt"
      FROM signers s
      JOIN envelopes e ON e.id = s.envelope_id
      WHERE s.id = $1
        AND s.envelope_id = $2
        AND e.user_id = $3
        AND s.photo_key IS NOT NULL
    `,
    [signerId, envelopeId, ownerUserId],
  );

  if (!row) {
    return null;
  }

  return {
    contentType: row.key.endsWith(".png") ? "image/png" : "image/jpeg",
    key: row.key,
    sha256: row.sha256,
    takenAt: Number(row.takenAt),
  };
}
