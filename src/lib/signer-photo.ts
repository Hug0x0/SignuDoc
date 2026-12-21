import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";

import { z } from "zod";

import { type DbExecutor, getDb, queryOne } from "./db/connection.ts";
import { signerPhotoFaceChecks } from "./signer-photo-analysis.ts";

// The photo a signer takes of themselves before signing, when the sender
// asked for one (issue #354). Everything about the image is checked here,
// on the server, before it is stored: that it is a JPEG or PNG, not too big
// in bytes or in pixels, and not too small to show a face. What the image
// shows is not: the server has no face detector. What the signer's browser
// checked (signer-photo-analysis.ts) is recorded as the browser reported
// it, and the certificate says so.

/** The largest photo accepted, in bytes. A camera frame as JPEG is far less. */
export const MAX_SIGNER_PHOTO_BYTES = 1.5 * 1024 * 1024;

/** Room for the base64 of the largest photo and its data URL prefix. */
const MAX_SIGNER_PHOTO_DATA_URL_LENGTH =
  Math.ceil(MAX_SIGNER_PHOTO_BYTES / 3) * 4 + 64;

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

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Width and height from a PNG's header, or null when it is not a PNG. */
function readPngSize(bytes: Buffer): { height: number; width: number } | null {
  const isPng =
    bytes.byteLength >= 24 &&
    PNG_SIGNATURE.every((value, index) => bytes[index] === value) &&
    bytes.toString("ascii", 12, 16) === "IHDR";

  return isPng
    ? { height: bytes.readUInt32BE(20), width: bytes.readUInt32BE(16) }
    : null;
}

/**
 * Width and height from a JPEG's frame header (its first SOF marker), or
 * null when it is not a JPEG or has no frame header before its image data.
 */
export function readJpegSize(
  bytes: Buffer,
): { height: number; width: number } | null {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }

  let offset = 2;

  while (offset + 4 <= bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      return null;
    }

    const marker = bytes[offset + 1]!;

    // Fill bytes before a marker.
    if (marker === 0xff) {
      offset += 1;
      continue;
    }

    // Markers that stand alone, with no length.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }

    // End of image, or the image data begins: no frame header was found.
    if (marker === 0xd9 || marker === 0xda) {
      return null;
    }

    const length = bytes.readUInt16BE(offset + 2);

    if (length < 2) {
      return null;
    }

    // SOF0 to SOF15, apart from DHT (C4), JPG (C8) and DAC (CC).
    const isFrameHeader =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;

    if (isFrameHeader) {
      if (offset + 9 > bytes.byteLength) {
        return null;
      }

      return {
        height: bytes.readUInt16BE(offset + 5),
        width: bytes.readUInt16BE(offset + 7),
      };
    }

    offset += 2 + length;
  }

  return null;
}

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

  // The bytes decide what the file is, not the type the browser named.
  const png = readPngSize(bytes);
  const jpeg = png ? null : readJpegSize(bytes);
  const size = png ?? jpeg;

  if (!size) {
    throw new SignerPhotoInputError(
      "The photo must be sent as a JPEG or PNG image.",
    );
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
