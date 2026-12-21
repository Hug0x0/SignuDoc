import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

import type pg from "pg";
import { ZodError } from "zod";

import { openTestDatabase } from "./db/test-database.ts";
import { ELECTRONIC_RECORDS_DISCLOSURE_VERSION } from "./electronic-records-disclosure.ts";
import {
  getPrepareEnvelopeDataForUser,
  getReviewEnvelopeDataForUser,
  replaceDraftEnvelopeFields,
  replaceDraftEnvelopeSigners,
} from "./envelopes.ts";
import type { EmailService } from "./services/email.ts";
import { issueSigningLink } from "./services/signing-links.ts";
import type { StorageService } from "./services/storage.ts";
import {
  getSigningPayloadForToken,
  recordSignerConsent,
  SigningMutationError,
  submitSigningForToken,
} from "./signing.ts";

// Execution choices against a real Postgres (issue #356): one signer's
// alternative signing blocks, of which they choose one. Sending waits until
// a choice has two blocks; signing is refused unless exactly one block of
// each choice is chosen, its required fields are filled in and the other
// blocks' fields are left empty. Run with `npm run test:db`.

process.env.APP_URL ??= "https://sign.example.test";

let database: pg.Pool;
const createdUsers: string[] = [];

before(async () => {
  database = await openTestDatabase();
  // The next signer's invitation reads the install's name through the shared pool.
  globalThis.__signudocPgPool = database;
});

after(async () => {
  await database.query(`delete from public."user" where id = any($1)`, [
    createdUsers,
  ]);
  await database.end();
});

async function createUser() {
  const userId = randomUUID();

  createdUsers.push(userId);
  await database.query(
    `insert into public."user" (id, name, email, role) values ($1, 'Sam Sender', $2, 'user')`,
    [userId, `${userId}@example.test`],
  );

  return userId;
}

async function createDraft() {
  const userId = await createUser();
  const envelopeId = randomUUID();

  await database.query(
    `
      insert into envelopes (
        id, user_id, title, status, source_pdf_key, source_pdf_filename,
        source_pdf_size_bytes, page_count, source_pdf_hash
      ) values ($1, $2, 'Subcontract', 'draft', $3, 'subcontract.pdf', 10, 1, $4)
    `,
    [envelopeId, userId, `test/${envelopeId}.pdf`, "a".repeat(64)],
  );
  await database.query(
    `
      insert into envelope_pages (id, envelope_id, page_number, width_pt, height_pt)
      values ($1, $2, 1, 612, 792)
    `,
    [randomUUID(), envelopeId],
  );

  const saved = await replaceDraftEnvelopeSigners(
    userId,
    envelopeId,
    {
      signers: [
        { email: "acme@example.test", name: "Acme Pty Ltd" },
        { email: "head@example.test", name: "Head Contractor" },
      ],
    },
    database,
  );

  return {
    acme: saved.signers[0]!.id,
    envelopeId,
    head: saved.signers[1]!.id,
    userId,
  };
}

function field(
  signerId: string,
  type: string,
  y: number,
  extra: Record<string, unknown> = {},
) {
  return {
    height: 0.04,
    page: 1,
    required: true,
    signerId,
    type,
    width: 0.2,
    x: 0.1,
    y,
    ...extra,
  };
}

test("an execution choice is saved with its blocks, and sending waits until it has two", async () => {
  const { acme, envelopeId, head, userId } = await createDraft();
  const choiceId = randomUUID();
  const block = (option: string, y: number, type = "signature") =>
    field(acme, type, y, {
      executionChoiceId: choiceId,
      executionOption: option,
    });
  const save = (fields: unknown[]) =>
    replaceDraftEnvelopeFields(userId, envelopeId, { fields }, database);
  const review = () =>
    getReviewEnvelopeDataForUser(userId, envelopeId, database);
  const headSignature = field(head, "signature", 0.9);

  // One block, as the editor saves it while the sender works.
  await save([headSignature, block("Sole director", 0.1)]);
  assert.match(
    (await review())?.disabledReason ?? "",
    /signing blocks for Acme Pty Ltd has only one block/,
  );

  // A block with no Signature field, and none outside the blocks, would
  // let the signer finish without signing.
  await save([
    headSignature,
    block("Sole director", 0.1),
    block("Individual", 0.2, "name"),
  ]);
  assert.match(
    (await review())?.disabledReason ?? "",
    /signing block for Acme Pty Ltd has no Signature field/,
  );

  await save([
    headSignature,
    block("Sole director", 0.1),
    block("Two directors", 0.2),
    block("Two directors", 0.3),
    block("Individual with witness", 0.4),
    block("Individual with witness", 0.5, "text"),
  ]);

  const reviewed = await review();

  assert.equal(reviewed?.canSend, true, reviewed?.disabledReason ?? "");

  const prepared = await getPrepareEnvelopeDataForUser(userId, envelopeId, {
    database,
  });
  const blockFields = prepared?.fields.filter(
    (entry) => entry.executionChoiceId === choiceId,
  );

  assert.deepEqual(
    blockFields?.map((entry) => entry.executionOption),
    [
      "Sole director",
      "Two directors",
      "Two directors",
      "Individual with witness",
      "Individual with witness",
    ],
  );
  assert.ok(blockFields?.every((entry) => entry.notApplicable === false));

  // The blocks of one choice belong to one signer.
  await assert.rejects(
    save([
      headSignature,
      block("Sole director", 0.1),
      field(head, "signature", 0.2, {
        executionChoiceId: choiceId,
        executionOption: "Two directors",
      }),
    ]),
    ZodError,
  );
  // A block needs its choice, and a choice its block.
  await assert.rejects(
    save([
      headSignature,
      field(acme, "signature", 0.1, { executionOption: "Sole director" }),
    ]),
    ZodError,
  );
});

const refuse = async (): Promise<never> => {
  throw new Error("not used");
};

// The signer types their signatures, so nothing touches storage.
const storageService: StorageService = {
  deleteObject: refuse,
  getObject: refuse,
  getObjectStream: refuse,
  headObject: refuse,
  putObject: refuse,
};

const emailService: EmailService = {
  async send(message) {
    return { accepted: [message.to], messageId: "m-1", rejected: [] };
  },
  async sendBatch() {
    throw new Error("not used");
  },
};

async function createSentEnvelope() {
  const userId = await createUser();
  const envelopeId = randomUUID();
  const acmeId = randomUUID();
  const now = Math.floor(Date.now() / 1000);
  const link = await issueSigningLink({ expiresInSeconds: 60, issuedAt: now });

  await database.query(
    `
      insert into envelopes (
        id, user_id, title, status, source_pdf_key, source_pdf_filename,
        source_pdf_size_bytes, page_count, source_pdf_hash, sent_at
      ) values ($1, $2, 'Subcontract', 'sent', $3, 'subcontract.pdf', 10, 1, $4, $5)
    `,
    [envelopeId, userId, `test/${envelopeId}.pdf`, "a".repeat(64), now],
  );
  await database.query(
    `
      insert into signers (
        id, envelope_id, name, email, sign_order, status,
        signing_token_hash, signing_token_expires_at, last_notified_at
      ) values ($1, $2, 'Acme Pty Ltd', $3, 1, 'notified', $4, $5, $6)
    `,
    [
      acmeId,
      envelopeId,
      `${acmeId}@example.test`,
      link.tokenHash,
      link.exp,
      now,
    ],
  );
  // A second signer, so the first one's signature does not seal the
  // document (which would read the PDF from storage).
  await database.query(
    `
      insert into signers (id, envelope_id, name, email, sign_order, status)
      values ($1, $2, 'Head Contractor', $3, 2, 'pending')
    `,
    [randomUUID(), envelopeId, `${randomUUID()}@example.test`],
  );

  return { acmeId, envelopeId, link };
}

test("a signer chooses one block, fills in its fields, and the others are not applicable", async () => {
  const { acmeId, envelopeId, link } = await createSentEnvelope();
  const plainDate = randomUUID();
  const soleSignature = randomUUID();
  const soleName = randomUUID();
  const firstDirector = randomUUID();
  const secondDirector = randomUUID();
  const individualSignature = randomUUID();
  const witnessed = randomUUID();

  await database.query(
    `
      insert into fields (
        id, envelope_id, signer_id, type, page, x, y, width, height,
        required, execution_choice_id, execution_option
      ) values
        ($1, $8, $9, 'date', 1, 0.1, 0.05, 0.2, 0.04, true, null, null),
        ($2, $8, $9, 'signature', 1, 0.1, 0.1, 0.2, 0.04, true, 'exec', 'Sole director'),
        ($3, $8, $9, 'text', 1, 0.4, 0.1, 0.2, 0.04, true, 'exec', 'Sole director'),
        ($4, $8, $9, 'signature', 1, 0.1, 0.3, 0.2, 0.04, true, 'exec', 'Two directors'),
        ($5, $8, $9, 'signature', 1, 0.4, 0.3, 0.2, 0.04, true, 'exec', 'Two directors'),
        ($6, $8, $9, 'signature', 1, 0.1, 0.5, 0.2, 0.04, true, 'exec', 'Individual with witness'),
        ($7, $8, $9, 'checkbox', 1, 0.4, 0.5, 0.03, 0.03, true, 'exec', 'Individual with witness')
    `,
    [
      plainDate,
      soleSignature,
      soleName,
      firstDirector,
      secondDirector,
      individualSignature,
      witnessed,
      envelopeId,
      acmeId,
    ],
  );

  // The signing page is told each field's block.
  const payload = await getSigningPayloadForToken(link.token, { database });

  assert.ok(payload && "currentSignerFields" in payload);

  const shownBlocks = new Map(
    payload.currentSignerFields.map((entry) => [
      entry.id,
      entry.executionOption ?? null,
    ]),
  );

  assert.equal(shownBlocks.get(plainDate), null);
  assert.equal(shownBlocks.get(soleName), "Sole director");
  assert.equal(shownBlocks.get(witnessed), "Individual with witness");

  await recordSignerConsent(
    link.token,
    { disclosureVersion: ELECTRONIC_RECORDS_DISCLOSURE_VERSION },
    { database },
  );

  const signature = (fieldId: string) => ({
    fieldId,
    inputMethod: "typed",
    type: "signature",
    value: "A. Director",
  });
  const submit = (
    executionChoices: Array<{ choiceId: string; option: string }> | undefined,
    fields: unknown[],
  ) =>
    submitSigningForToken(
      link.token,
      {
        clientTimezoneOffsetMinutes: 0,
        ...(executionChoices ? { executionChoices } : {}),
        fields,
      },
      { database, emailService, storageService },
    );
  const refusedWith = (message: RegExp) => (error: unknown) =>
    error instanceof SigningMutationError &&
    error.statusCode === 400 &&
    message.test(error.message);
  const twoDirectors = [{ choiceId: "exec", option: "Two directors" }];
  const bothDirectors = [signature(firstDirector), signature(secondDirector)];

  // No block chosen.
  await assert.rejects(
    submit(undefined, bothDirectors),
    refusedWith(/Choose which signing block applies/),
  );
  // A block that is not on the document, or another signer's choice.
  await assert.rejects(
    submit([{ choiceId: "exec", option: "Three directors" }], bothDirectors),
    refusedWith(/not on this document/),
  );
  await assert.rejects(
    submit(
      [...twoDirectors, { choiceId: "elsewhere", option: "Two directors" }],
      bothDirectors,
    ),
    refusedWith(/not on this document/),
  );
  // Two blocks of one choice.
  await assert.rejects(
    submit(
      [...twoDirectors, { choiceId: "exec", option: "Sole director" }],
      bothDirectors,
    ),
    refusedWith(/only one signing block/),
  );
  // The chosen block's required fields must be filled in.
  await assert.rejects(
    submit(twoDirectors, [signature(firstDirector)]),
    refusedWith(/Complete all required fields/),
  );
  // A field of a block not chosen must stay empty.
  await assert.rejects(
    submit(twoDirectors, [...bothDirectors, signature(soleSignature)]),
    refusedWith(/signing block you did not choose was filled in/),
  );
  await assert.rejects(
    submit(twoDirectors, [
      ...bothDirectors,
      { fieldId: witnessed, checked: true, type: "checkbox" },
    ]),
    refusedWith(/signing block you did not choose was filled in/),
  );

  // Two directors: their two signatures, the date outside the choice, and
  // an unticked box of another block, which is as good as empty. The
  // required name of the sole director's block is not asked for.
  await submit(twoDirectors, [
    ...bothDirectors,
    { fieldId: witnessed, checked: false, type: "checkbox" },
  ]);

  const stored = await database.query<{
    checked: boolean | null;
    id: string;
    input_method: string | null;
    not_applicable: boolean;
    submitted_at: string | null;
    value: string | null;
  }>(
    `
      select id, value, checked, input_method, not_applicable, submitted_at
      from fields where envelope_id = $1
    `,
    [envelopeId],
  );
  const byId = new Map(stored.rows.map((row) => [row.id, row]));

  for (const id of [firstDirector, secondDirector]) {
    assert.equal(byId.get(id)?.value, "A. Director");
    assert.equal(byId.get(id)?.input_method, "typed");
    assert.equal(byId.get(id)?.not_applicable, false);
  }

  assert.equal(byId.get(plainDate)?.not_applicable, false);
  assert.ok(byId.get(plainDate)?.value);

  for (const id of [soleSignature, soleName, individualSignature, witnessed]) {
    const row = byId.get(id);

    assert.equal(row?.not_applicable, true, id);
    assert.equal(row?.value, null);
    assert.equal(row?.checked, null);
    assert.equal(row?.input_method, null);
    assert.notEqual(row?.submitted_at, null);
  }

  // The signed event records the block chosen, for the certificate.
  const signed = await database.query<{ metadata: Record<string, unknown> }>(
    `select metadata from audit_events where envelope_id = $1 and event = 'signed'`,
    [envelopeId],
  );

  assert.deepEqual(signed.rows[0]?.metadata.executionChoices, [
    { choiceId: "exec", option: "Two directors" },
  ]);
});

test("the database keeps blocks together with their choice, and N/A fields empty", async () => {
  const { acmeId, envelopeId } = await createSentEnvelope();
  const insert = (values: {
    checked?: boolean | null;
    choiceId?: string | null;
    notApplicable?: boolean;
    option?: string | null;
    value?: string | null;
  }) =>
    database.query(
      `
        insert into fields (
          id, envelope_id, signer_id, type, page, x, y, width, height,
          execution_choice_id, execution_option, not_applicable, value, checked
        ) values ($1, $2, $3, 'text', 1, 0.1, 0.1, 0.2, 0.04, $4, $5, $6, $7, $8)
      `,
      [
        randomUUID(),
        envelopeId,
        acmeId,
        values.choiceId ?? null,
        values.option ?? null,
        values.notApplicable ?? false,
        values.value ?? null,
        values.checked ?? null,
      ],
    );
  const together = /fields_execution_option_with_choice/;
  const empty = /fields_not_applicable_only_in_execution_choices/;

  await insert({});
  await insert({ choiceId: "c", option: "Sole director" });
  await insert({ choiceId: "c", notApplicable: true, option: "Sole director" });
  await assert.rejects(insert({ choiceId: "c" }), together);
  await assert.rejects(insert({ option: "Sole director" }), together);
  await assert.rejects(
    insert({ choiceId: "c", option: "x".repeat(81) }),
    together,
  );
  await assert.rejects(insert({ notApplicable: true }), empty);
  await assert.rejects(
    insert({
      choiceId: "c",
      notApplicable: true,
      option: "Sole director",
      value: "typed anyway",
    }),
    empty,
  );
});
