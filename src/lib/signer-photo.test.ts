import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { createHash } from "node:crypto";
import { test } from "node:test";

import type { AuditEventRecord } from "./schemas/envelope.ts";
import { permissionsPolicyFor } from "./security/permissions-policy.ts";
import { describeSignerPhotoEvidence } from "./services/pdf-finalize.ts";
import { buildSignerPhotoKey } from "./services/storage-keys.ts";
import {
  MAX_SIGNER_PHOTO_BYTES,
  parseSignerPhotoDataUrl,
  SignerPhotoInputError,
  signerPhotoRequestSchema,
} from "./signer-photo.ts";
import {
  cameraJpeg,
  headerOnlyJpeg,
  headerOnlyPng,
  jpegBytes,
  jpegDataUrl,
  pngBytes,
} from "./signer-photo-test-support.ts";
import { buildSignerPrivacyNotice } from "./signer-privacy.ts";

test("a camera JPEG is accepted, with its size and the SHA-256 of its bytes", () => {
  const bytes = jpegBytes(1280, 720);
  const photo = parseSignerPhotoDataUrl(
    `data:image/jpeg;base64,${bytes.toString("base64")}`,
  );

  assert.equal(photo.contentType, "image/jpeg");
  assert.equal(photo.extension, "jpg");
  assert.equal(photo.width, 1280);
  assert.equal(photo.height, 720);
  assert.equal(photo.sha256, createHash("sha256").update(bytes).digest("hex"));
  assert.deepEqual(Buffer.from(photo.body), bytes);
});

test("a PNG is accepted too, and the bytes decide the type, not the label", () => {
  const photo = parseSignerPhotoDataUrl(
    `data:image/jpeg;base64,${pngBytes(640, 480).toString("base64")}`,
  );

  assert.equal(photo.contentType, "image/png");
  assert.equal(photo.extension, "png");
  assert.equal(photo.width, 640);
});

test("a photo from a standard JPEG encoder is read through to its end", () => {
  // Colour, 2x2 chroma subsampling and restart markers.
  const photo = parseSignerPhotoDataUrl(
    `data:image/jpeg;base64,${cameraJpeg().toString("base64")}`,
  );

  assert.equal(photo.width, 160);
  assert.equal(photo.height, 120);
});

test("fill bytes before a marker do not stop a JPEG from being read", () => {
  const photo = parseSignerPhotoDataUrl(
    `data:image/jpeg;base64,${jpegBytes(800, 600, { fillBefore: true }).toString("base64")}`,
  );

  assert.equal(photo.width, 800);
});

test("a photo that is only a header naming a size, with no picture, is refused", () => {
  for (const bytes of [headerOnlyJpeg(1280, 720), headerOnlyPng(640, 480)]) {
    assert.throws(
      () =>
        parseSignerPhotoDataUrl(
          `data:image/jpeg;base64,${bytes.toString("base64")}`,
        ),
      /could not be read/,
    );
  }
});

test("a cut-off or damaged photo is refused", () => {
  const camera = cameraJpeg();
  const png = pngBytes(640, 480);
  const damagedPng = Buffer.from(png);

  // A byte of the image data, so its chunk's CRC no longer matches.
  damagedPng[50] = damagedPng[50]! ^ 0xff;

  for (const bytes of [
    // Without its last quarter, end-of-image marker included.
    camera.subarray(0, Math.floor(camera.byteLength * 0.75)),
    // The scan without its end-of-image marker.
    camera.subarray(0, camera.byteLength - 2),
    png.subarray(0, png.byteLength - 20),
    damagedPng,
  ]) {
    assert.throws(
      () =>
        parseSignerPhotoDataUrl(
          `data:image/jpeg;base64,${bytes.toString("base64")}`,
        ),
      /could not be read/,
    );
  }
});

test("anything that is not a JPEG or PNG image is refused", () => {
  for (const dataUrl of [
    "data:image/gif;base64,R0lGODlhAQABAAAAACw=",
    `data:image/jpeg;base64,${Buffer.from("hello world, not an image").toString("base64")}`,
    "data:text/plain;base64,aGVsbG8=",
    "https://example.com/me.jpg",
    "data:image/jpeg;base64,",
  ]) {
    assert.throws(
      () => parseSignerPhotoDataUrl(dataUrl),
      SignerPhotoInputError,
      dataUrl.slice(0, 30),
    );
  }
});

test("a photo too big in bytes, or of a size no camera takes, is refused", () => {
  const oversized = Buffer.concat([
    jpegBytes(1280, 720),
    Buffer.alloc(MAX_SIGNER_PHOTO_BYTES),
  ]);

  assert.throws(
    () =>
      parseSignerPhotoDataUrl(
        `data:image/jpeg;base64,${oversized.toString("base64")}`,
      ),
    /too large/,
  );
  assert.throws(() => parseSignerPhotoDataUrl(jpegDataUrl(40, 40)), /size/);
  assert.throws(() => parseSignerPhotoDataUrl(jpegDataUrl(9000, 600)), /size/);
  assert.throws(
    () =>
      parseSignerPhotoDataUrl(
        `data:image/png;base64,${headerOnlyPng(60000, 60000).toString("base64")}`,
      ),
    /size/,
  );
});

test("the request names one of the known face check results and nothing else", () => {
  const base = { imageDataUrl: jpegDataUrl(640, 480), motionDetected: true };

  assert.equal(
    signerPhotoRequestSchema.safeParse({ ...base, faceCheck: "face_detected" })
      .success,
    true,
  );
  assert.equal(
    signerPhotoRequestSchema.safeParse({
      ...base,
      faceCheck: "face_check_unavailable",
    }).success,
    true,
  );
  assert.equal(
    signerPhotoRequestSchema.safeParse({ ...base, faceCheck: "verified" })
      .success,
    false,
  );
  assert.equal(
    signerPhotoRequestSchema.safeParse({
      faceCheck: "face_detected",
      imageDataUrl: jpegDataUrl(640, 480),
    }).success,
    false,
  );
});

test("a signer's photo is stored under its envelope's folder, with a key of its own", () => {
  const key = buildSignerPhotoKey({
    envelopeId: "env-1",
    extension: "jpg",
    photoId: "photo-1",
    signerId: "signer-1",
    userId: "user-1",
  });

  assert.equal(key, "users/user-1/envelopes/env-1/photos/signer-1-photo-1.jpg");
});

test("only signing pages may use the camera", () => {
  assert.match(permissionsPolicyFor("/sign/abc"), /camera=\(self\)/);
  assert.match(permissionsPolicyFor("/embed/sign/abc"), /camera=\(self\)/);
  assert.match(permissionsPolicyFor("/dashboard"), /camera=\(\)/);
  assert.match(permissionsPolicyFor("/api/signing/abc/photo"), /camera=\(\)/);
  assert.match(permissionsPolicyFor("/sign/abc"), /microphone=\(\)/);
});

test("the built-in signer privacy notice mentions the photo a sender may ask for", () => {
  const notice = buildSignerPrivacyNotice(
    { organizationName: null, retentionDays: null, supportAddress: null },
    {},
  );

  assert.match(notice.photo, /photo of you/);
  assert.match(notice.photo, /deleted with the document/);
  assert.match(notice.photo, /No face is recognised/);
});

function auditEvent(
  event: AuditEventRecord["event"],
  createdAt: number,
  metadata: Record<string, unknown>,
): AuditEventRecord {
  return {
    actorEmail: "riley@example.test",
    actorType: "signer",
    createdAt,
    envelopeId: "env-1",
    event,
    id: `${event}-${String(createdAt)}`,
    ipAddress: "203.0.113.5",
    metadata: { signerId: "signer-1", ...metadata },
    userAgent: "Test",
  } as AuditEventRecord;
}

test("the certificate names the photo by its hash and says only what was checked", () => {
  const first = auditEvent("photo_captured", 1_800_000_000, {
    faceCheck: "face_check_unavailable",
    motionDetected: true,
    sha256: "a".repeat(64),
  });
  const retake = auditEvent("photo_captured", 1_800_000_100, {
    faceCheck: "face_detected",
    motionDetected: true,
    retake: true,
    sha256: "b".repeat(64),
  });

  // Not signed yet: the last photo taken.
  const unsigned = describeSignerPhotoEvidence(undefined, [first, retake]);

  assert.equal(unsigned.length, 2);
  assert.match(unsigned[0]!, new RegExp(`SHA-256 ${"b".repeat(64)}`));
  assert.match(
    unsigned[1]!,
    /Photo taken with the device camera; face detection: passed/,
  );
  assert.match(unsigned[1]!, /server did not check the face/);

  // Signed: the photo recorded with the signature.
  const signed = auditEvent("signed", 1_800_000_200, {
    photo: {
      faceCheck: "face_check_unavailable",
      motionDetected: true,
      sha256: "a".repeat(64),
      takenAt: 1_800_000_000,
    },
  });
  const atSignature = describeSignerPhotoEvidence(signed, [
    first,
    retake,
    signed,
  ]);

  assert.match(atSignature[0]!, new RegExp(`SHA-256 ${"a".repeat(64)}`));
  assert.match(
    atSignature[1]!,
    /face detection: not available in the signer's browser/,
  );
  assert.doesNotMatch(atSignature[1]!, /passed/);

  assert.deepEqual(describeSignerPhotoEvidence(undefined, []), []);
});
