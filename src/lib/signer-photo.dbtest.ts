import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";

import type pg from "pg";

import { openTestDatabase } from "./db/test-database.ts";
import { ELECTRONIC_RECORDS_DISCLOSURE_VERSION } from "./electronic-records-disclosure.ts";
import { correctSentEnvelopeSigner } from "./envelopes.ts";
import { listEnvelopeStorageKeys } from "./retention.ts";
import type { EmailService } from "./services/email.ts";
import { listAuditEventsForEnvelope } from "./services/audit.ts";
import { describeSignerPhotoEvidence } from "./services/pdf-finalize.ts";
import { issueSigningLink } from "./services/signing-links.ts";
import {
  createStorageService,
  type StorageService,
} from "./services/storage.ts";
import {
  getSigningPayloadForToken,
  recordSignerConsent,
  recordSignerPhoto,
  SigningMutationError,
  submitSigningForToken,
} from "./signing.ts";
import { jpegBytes } from "./signer-photo-test-support.ts";

// The live photo a sender can ask a signer to take before signing (issue
// #354), against a real Postgres: signing is refused without it, and a
// photo taken is stored, recorded in the audit trail and on the
// certificate, replaced by a retake, and deleted with the envelope.
// Run with `npm run test:db`.

process.env.APP_URL ??= "https://sign.example.test";

const DAY = 24 * 60 * 60;

let database: pg.Pool;
let storageDir: string;
let storageService: StorageService;
const createdUsers: string[] = [];

const emailService: EmailService = {
  async send(message) {
    return { accepted: [message.to], messageId: "m-1", rejected: [] };
  },
  async sendBatch() {
    throw new Error("not used");
  },
};

const requestMeta = { ipAddress: "203.0.113.7", userAgent: "PhotoTest/1.0" };

before(async () => {
  database = await openTestDatabase();
  // The next signer's invitation reads the install's name through the shared pool.
  globalThis.__signudocPgPool = database;
  storageDir = await mkdtemp(path.join(tmpdir(), "signudoc-signer-photo-"));
  Object.assign(process.env, {
    STORAGE_DRIVER: "local",
    STORAGE_LOCAL_DIR: storageDir,
  });
  storageService = createStorageService();
});

after(async () => {
  await database.query(`delete from public."user" where id = any($1)`, [
    createdUsers,
  ]);
  await database.end();
  await rm(storageDir, { force: true, recursive: true });
});

/**
 * A sent envelope with two signers, so the first one's signature does not
 * finish it. The first is asked for a photo when `requirePhoto` is set.
 */
async function createEnvelope({ requirePhoto }: { requirePhoto: boolean }) {
  const userId = randomUUID();
  const envelopeId = randomUUID();
  const signerId = randomUUID();
  const secondId = randomUUID();
  const signatureId = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const link = await issueSigningLink({ expiresInSeconds: DAY, issuedAt: now });

  createdUsers.push(userId);
  await database.query(
    `insert into public."user" (id, name, email, role) values ($1, 'Sam Sender', $2, 'user')`,
    [userId, `${userId}@example.test`],
  );
  await database.query(
    `
      insert into envelopes (
        id, user_id, title, status, source_pdf_key, source_pdf_filename,
        source_pdf_size_bytes, page_count, source_pdf_hash, sent_at
      ) values ($1, $2, 'Lease', 'sent', $3, 'lease.pdf', 10, 1, $4, $5)
    `,
    [envelopeId, userId, `test/${envelopeId}.pdf`, "a".repeat(64), now],
  );
  await database.query(
    `
      insert into envelope_pages (id, envelope_id, page_number, width_pt, height_pt)
      values ($1, $2, 1, 612, 792)
    `,
    [randomUUID(), envelopeId],
  );
  await database.query(
    `
      insert into signers (
        id, envelope_id, name, email, sign_order, status,
        signing_token_hash, signing_token_expires_at, last_notified_at,
        require_photo
      ) values ($1, $2, 'Riley Recipient', $3, 1, 'notified', $4, $5, $6, $7)
    `,
    [
      signerId,
      envelopeId,
      `${signerId}@example.test`,
      link.tokenHash,
      link.exp,
      now,
      requirePhoto,
    ],
  );
  await database.query(
    `
      insert into signers (id, envelope_id, name, email, sign_order, status)
      values ($1, $2, 'Casey Second', $3, 2, 'pending')
    `,
    [secondId, envelopeId, `${secondId}@example.test`],
  );
  await database.query(
    `
      insert into fields (
        id, envelope_id, signer_id, type, page, x, y, width, height
      ) values ($1, $2, $3, 'signature', 1, 0.1, 0.1, 0.2, 0.1)
    `,
    [signatureId, envelopeId, signerId],
  );
  await recordSignerConsent(
    link.token,
    { disclosureVersion: ELECTRONIC_RECORDS_DISCLOSURE_VERSION },
    { database },
  );

  return { envelopeId, signatureId, signerId, token: link.token, userId };
}

function submit(token: string, signatureId: string) {
  return submitSigningForToken(
    token,
    {
      clientTimezoneOffsetMinutes: 0,
      fields: [
        {
          fieldId: signatureId,
          inputMethod: "typed",
          type: "signature",
          value: "Riley Recipient",
        },
      ],
    },
    { database, emailService, requestMeta, storageService },
  );
}

function takePhoto(
  token: string,
  bytes: Buffer,
  faceCheck: "face_check_unavailable" | "face_detected",
) {
  return recordSignerPhoto(
    token,
    {
      faceCheck,
      imageDataUrl: `data:image/jpeg;base64,${bytes.toString("base64")}`,
      motionDetected: true,
    },
    { database, requestMeta, storageService },
  );
}

async function photoRow(signerId: string) {
  const result = await database.query<{
    photo_face_check: string | null;
    photo_key: string | null;
    photo_sha256: string | null;
    photo_taken_at: string | number | null;
    status: string;
  }>(
    `
      select photo_face_check, photo_key, photo_sha256, photo_taken_at, status
      from signers where id = $1
    `,
    [signerId],
  );

  return result.rows[0]!;
}

async function storedObjectExists(key: string) {
  return (await storageService.headObject(key)).exists;
}

test("signing is refused while the photo the sender asked for is missing", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });
  const payload = await getSigningPayloadForToken(envelope.token, {
    database,
  });

  assert.equal(payload.photo?.takenAt, null);
  assert.match(payload.photo?.captureUrl ?? "", /\/photo$/);

  await assert.rejects(
    () => submit(envelope.token, envelope.signatureId),
    (error: unknown) =>
      error instanceof SigningMutationError &&
      error.statusCode === 409 &&
      /photo/.test(error.message),
  );

  const row = await photoRow(envelope.signerId);

  assert.equal(row.status, "notified", "nothing was signed");
  assert.equal(row.photo_key, null);
});

test("a photo taken is stored and recorded, and the signature and certificate name it", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });
  const bytes = jpegBytes(1280, 720);
  const result = await takePhoto(
    envelope.token,
    bytes,
    "face_check_unavailable",
  );
  const row = await photoRow(envelope.signerId);

  assert.match(result.sha256, /^[0-9a-f]{64}$/);
  assert.equal(row.photo_sha256, result.sha256);
  assert.equal(row.photo_face_check, "face_check_unavailable");
  assert.equal(Number(row.photo_taken_at), result.takenAt);
  assert.ok(row.photo_key?.includes(`/envelopes/${envelope.envelopeId}/`));
  assert.ok(await storedObjectExists(row.photo_key!));

  // The payload now says the photo was taken.
  const payload = await getSigningPayloadForToken(envelope.token, {
    database,
  });

  assert.equal(payload.photo?.takenAt, result.takenAt);

  // It goes with the envelope's files when the envelope is deleted.
  assert.ok(
    (await listEnvelopeStorageKeys(envelope.envelopeId, database)).includes(
      row.photo_key!,
    ),
  );

  await submit(envelope.token, envelope.signatureId);

  const events = await listAuditEventsForEnvelope(
    envelope.envelopeId,
    database,
  );
  const captured = events.find((event) => event.event === "photo_captured");
  const signed = events.find((event) => event.event === "signed");

  assert.ok(captured, "the photo is in the audit trail");
  assert.equal(captured.metadata?.sha256, result.sha256);
  assert.equal(captured.metadata?.faceCheck, "face_check_unavailable");
  assert.equal(captured.metadata?.motionDetected, true);
  assert.equal(captured.metadata?.signerId, envelope.signerId);
  assert.equal(captured.ipAddress, requestMeta.ipAddress);
  assert.equal(captured.userAgent, requestMeta.userAgent);
  assert.equal(captured.createdAt, result.takenAt);
  assert.equal(
    JSON.stringify(captured.metadata).includes(row.photo_key!),
    false,
    "the audit trail names the photo by its hash, not where it is stored",
  );

  assert.deepEqual(signed?.metadata?.photo, {
    faceCheck: "face_check_unavailable",
    motionDetected: true,
    sha256: result.sha256,
    takenAt: result.takenAt,
  });

  const certificateLines = describeSignerPhotoEvidence(
    signed,
    events.filter((event) => event.metadata?.signerId === envelope.signerId),
  );

  assert.match(certificateLines[0] ?? "", new RegExp(result.sha256));
  assert.match(
    certificateLines[1] ?? "",
    /face detection: not available in the signer's browser/,
  );
  assert.equal((await photoRow(envelope.signerId)).status, "signed");
});

test("a retake replaces the photo and deletes the one it replaced", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });

  await takePhoto(envelope.token, jpegBytes(1280, 720), "face_detected");

  const firstKey = (await photoRow(envelope.signerId)).photo_key!;
  const retake = await takePhoto(
    envelope.token,
    jpegBytes(640, 480),
    "face_detected",
  );
  const row = await photoRow(envelope.signerId);

  assert.notEqual(row.photo_key, firstKey);
  assert.equal(row.photo_sha256, retake.sha256);
  assert.equal(await storedObjectExists(firstKey), false);
  assert.ok(await storedObjectExists(row.photo_key!));

  const pending = await database.query(
    `select 1 from pending_file_deletions where storage_key = $1`,
    [firstKey],
  );

  assert.equal(pending.rowCount, 0, "deleted, so no longer queued");

  const events = await listAuditEventsForEnvelope(
    envelope.envelopeId,
    database,
  );

  assert.deepEqual(
    events
      .filter((event) => event.event === "photo_captured")
      .map((event) => event.metadata?.retake ?? false),
    [false, true],
  );
});

test("no photo is taken for a signer the sender did not ask one of", async () => {
  const envelope = await createEnvelope({ requirePhoto: false });

  await assert.rejects(
    () => takePhoto(envelope.token, jpegBytes(1280, 720), "face_detected"),
    (error: unknown) =>
      error instanceof SigningMutationError && error.statusCode === 400,
  );

  const payload = await getSigningPayloadForToken(envelope.token, {
    database,
  });

  assert.equal(payload.photo, null);

  // And signing goes ahead without one.
  await submit(envelope.token, envelope.signatureId);
  assert.equal((await photoRow(envelope.signerId)).status, "signed");
});

test("a photo that is not a camera image is refused and nothing is kept", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });

  await assert.rejects(
    () =>
      recordSignerPhoto(
        envelope.token,
        {
          faceCheck: "face_detected",
          imageDataUrl: `data:image/jpeg;base64,${Buffer.from("not a photo").toString("base64")}`,
          motionDetected: true,
        },
        { database, requestMeta, storageService },
      ),
    (error: unknown) =>
      error instanceof SigningMutationError && error.statusCode === 400,
  );

  assert.equal((await photoRow(envelope.signerId)).photo_key, null);

  const events = await listAuditEventsForEnvelope(
    envelope.envelopeId,
    database,
  );

  assert.equal(
    events.some((event) => event.event === "photo_captured"),
    false,
  );
});

test("correcting the signer clears the previous person's photo and queues its file", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });

  await takePhoto(envelope.token, jpegBytes(1280, 720), "face_detected");

  const photoKey = (await photoRow(envelope.signerId)).photo_key!;

  await correctSentEnvelopeSigner(
    envelope.userId,
    envelope.envelopeId,
    envelope.signerId,
    { name: "Riley Corrected" },
    {
      ipAddress: "203.0.113.8",
      senderEmail: "sam@example.test",
      senderName: "Sam Sender",
      userAgent: "test",
    },
    { database, emailService },
  );

  const row = await photoRow(envelope.signerId);

  assert.equal(row.photo_key, null);
  assert.equal(row.photo_sha256, null);
  assert.equal(row.photo_taken_at, null);

  const pending = await database.query(
    `select envelope_id from pending_file_deletions where storage_key = $1`,
    [photoKey],
  );

  assert.equal(pending.rows[0]?.envelope_id, envelope.envelopeId);
});

test("a photo upload under way does not save once the link has been revoked", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });
  const keptKeys: string[] = [];
  // Removing an embedding site expires its links while the token hash and
  // the status stay as they were. Doing it during the upload is the window
  // between the first check and the signer lock.
  const revokingStorage: StorageService = {
    ...storageService,
    async putObject(input) {
      keptKeys.push(input.key);
      const stored = await storageService.putObject(input);
      await database.query(
        `update signers set signing_token_expires_at = $1 where id = $2`,
        [Math.floor(Date.now() / 1000) - 60, envelope.signerId],
      );
      return stored;
    },
  };

  await assert.rejects(
    () =>
      recordSignerPhoto(
        envelope.token,
        {
          faceCheck: "face_check_unavailable",
          imageDataUrl: `data:image/jpeg;base64,${jpegBytes(640, 480).toString("base64")}`,
          motionDetected: true,
        },
        { database, requestMeta, storageService: revokingStorage },
      ),
    (error: unknown) =>
      error instanceof SigningMutationError && error.statusCode === 409,
  );

  const row = await photoRow(envelope.signerId);
  const events = await listAuditEventsForEnvelope(
    envelope.envelopeId,
    database,
  );

  assert.equal(row.photo_key, null, "no photo was saved");
  assert.equal(keptKeys.length, 1);
  assert.equal(
    await storedObjectExists(keptKeys[0]!),
    false,
    "the uploaded file was deleted",
  );
  assert.ok(!events.some((event) => event.event === "photo_captured"));
});

test("a photo upload under way does not save once the envelope has been voided", async () => {
  const envelope = await createEnvelope({ requirePhoto: true });
  const keptKeys: string[] = [];
  // The photo transaction takes the envelope before the signer, as a void
  // does, so it waits for a void under way and then finds it voided.
  const voidingStorage: StorageService = {
    ...storageService,
    async putObject(input) {
      keptKeys.push(input.key);
      const stored = await storageService.putObject(input);
      await database.query(
        `update envelopes set status = 'voided' where id = $1`,
        [envelope.envelopeId],
      );
      return stored;
    },
  };

  await assert.rejects(
    () =>
      recordSignerPhoto(
        envelope.token,
        {
          faceCheck: "face_check_unavailable",
          imageDataUrl: `data:image/jpeg;base64,${jpegBytes(640, 480).toString("base64")}`,
          motionDetected: true,
        },
        { database, requestMeta, storageService: voidingStorage },
      ),
    (error: unknown) =>
      error instanceof SigningMutationError && error.statusCode === 409,
  );

  const row = await photoRow(envelope.signerId);
  const events = await listAuditEventsForEnvelope(
    envelope.envelopeId,
    database,
  );

  assert.equal(row.photo_key, null, "no photo was saved");
  assert.equal(keptKeys.length, 1);
  assert.equal(
    await storedObjectExists(keptKeys[0]!),
    false,
    "the uploaded file was deleted",
  );
  assert.ok(!events.some((event) => event.event === "photo_captured"));
});
