import assert from "node:assert/strict";
import test from "node:test";

import {
  describeChoiceFieldProblem,
  describeExecutionChoiceProblem,
  findChoiceFieldProblem,
  findExecutionChoiceProblem,
  isApplicableField,
  isExecutionChoiceField,
  isNotApplicableField,
  judgeExecutionChoices,
  listExecutionChoices,
} from "./field-choices.ts";
import {
  fieldPlacementListSchema,
  fieldPlacementSchema,
  signingSubmissionSchema,
} from "./schemas/field.ts";

const signerId = "signer-1";

function blockField(
  option: string,
  choiceId = "execution",
  extra: Record<string, unknown> = {},
) {
  return {
    executionChoiceId: choiceId,
    executionOption: option,
    required: true,
    signerId,
    type: "signature",
    ...extra,
  };
}

const placement = {
  height: 0.05,
  page: 1,
  signerId,
  width: 0.2,
  x: 0.1,
  y: 0.1,
};

test("the execution choices are listed with their blocks in the order they first come", () => {
  const plain = { required: true, signerId, type: "signature" };
  const choices = listExecutionChoices([
    blockField("Sole director"),
    plain,
    blockField("Two directors"),
    blockField("Sole director"),
    blockField("Individual with witness"),
    blockField("Yes", "other"),
  ]);

  assert.deepEqual(choices, [
    {
      choiceId: "execution",
      options: ["Sole director", "Two directors", "Individual with witness"],
      signerId,
    },
    { choiceId: "other", options: ["Yes"], signerId },
  ]);
  assert.equal(isExecutionChoiceField(blockField("Sole director")), true);
  assert.equal(isExecutionChoiceField({ executionChoiceId: "x" }), false);
});

test("a field is applicable outside any choice, or in the chosen block only", () => {
  const plain = {};
  const sole = blockField("Sole director");
  const two = blockField("Two directors");

  // Nothing chosen yet: the blocks are neither filled in nor N/A.
  assert.equal(isApplicableField(plain, new Map()), true);
  assert.equal(isApplicableField(sole, new Map()), false);
  assert.equal(isNotApplicableField(sole, new Map()), false);
  assert.equal(isNotApplicableField(plain, new Map()), false);

  const chosen = new Map([["execution", "Two directors"]]);

  assert.equal(isApplicableField(two, chosen), true);
  assert.equal(isNotApplicableField(two, chosen), false);
  assert.equal(isApplicableField(sole, chosen), false);
  assert.equal(isNotApplicableField(sole, chosen), true);
  assert.equal(isApplicableField(plain, chosen), true);
});

test("the signer chooses exactly one existing block in every choice", () => {
  const fields = [
    blockField("Sole director"),
    blockField("Two directors"),
    blockField("Yes", "witnessed"),
    blockField("No", "witnessed"),
  ];

  assert.equal(
    judgeExecutionChoices(fields, [
      { choiceId: "execution", option: "Two directors" },
      { choiceId: "witnessed", option: "No" },
    ]),
    null,
  );
  assert.deepEqual(
    judgeExecutionChoices(fields, [
      { choiceId: "execution", option: "Two directors" },
    ]),
    { choiceId: "witnessed", kind: "missing" },
  );
  assert.deepEqual(judgeExecutionChoices(fields, []), {
    choiceId: "execution",
    kind: "missing",
  });
  assert.deepEqual(
    judgeExecutionChoices(fields, [
      { choiceId: "execution", option: "Two directors" },
      { choiceId: "execution", option: "Sole director" },
      { choiceId: "witnessed", option: "No" },
    ]),
    { choiceId: "execution", kind: "duplicate" },
  );
  assert.deepEqual(
    judgeExecutionChoices(fields, [
      { choiceId: "execution", option: "Three directors" },
      { choiceId: "witnessed", option: "No" },
    ]),
    { choiceId: "execution", kind: "unknown_option" },
  );
  assert.deepEqual(
    judgeExecutionChoices(fields, [
      { choiceId: "execution", option: "Sole director" },
      { choiceId: "witnessed", option: "No" },
      { choiceId: "someone-else", option: "Sole director" },
    ]),
    { choiceId: "someone-else", kind: "unknown_choice" },
  );
  // A signer without any choice has nothing to choose, and may not.
  assert.equal(judgeExecutionChoices([{ signerId }], []), null);
  assert.equal(
    judgeExecutionChoices(
      [{ signerId }],
      [{ choiceId: "execution", option: "Sole director" }],
    )?.kind,
    "unknown_choice",
  );

  for (const kind of [
    "missing",
    "duplicate",
    "unknown_choice",
    "unknown_option",
  ] as const) {
    assert.ok(
      describeExecutionChoiceProblem({ choiceId: "execution", kind }).length >
        0,
    );
  }
});

test("a choice with a single block cannot be sent", () => {
  assert.equal(findExecutionChoiceProblem([]), null);
  assert.deepEqual(findExecutionChoiceProblem([blockField("Sole director")]), {
    kind: "execution_choice_options",
    signerId,
  });
  // Two fields of the same block are still one block.
  assert.deepEqual(
    findChoiceFieldProblem([
      blockField("Sole director"),
      blockField("Sole director"),
    ]),
    { kind: "execution_choice_options", signerId },
  );
  assert.equal(
    findChoiceFieldProblem([
      blockField("Sole director"),
      blockField("Two directors"),
    ]),
    null,
  );
  assert.match(
    describeChoiceFieldProblem(
      { kind: "execution_choice_options", signerId },
      "Acme Pty Ltd",
    ),
    /signing blocks for Acme Pty Ltd has only one block/,
  );
});

test("a field names its block together with its choice", () => {
  assert.equal(
    fieldPlacementSchema.safeParse({
      ...placement,
      executionChoiceId: "execution",
      executionOption: "Sole director",
      type: "signature",
    }).success,
    true,
  );
  assert.equal(
    fieldPlacementSchema.safeParse({
      ...placement,
      executionChoiceId: "execution",
      type: "signature",
    }).success,
    false,
  );
  assert.equal(
    fieldPlacementSchema.safeParse({
      ...placement,
      executionOption: "Sole director",
      type: "signature",
    }).success,
    false,
  );
  assert.equal(
    fieldPlacementSchema.safeParse({
      ...placement,
      executionChoiceId: "execution",
      executionOption: "x".repeat(81),
      type: "signature",
    }).success,
    false,
  );
  assert.equal(
    fieldPlacementSchema.safeParse({
      ...placement,
      executionChoiceId: "execution",
      executionOption: "   ",
      type: "signature",
    }).success,
    false,
  );
});

test("the blocks of a choice belong to one signer and keep each group whole", () => {
  const field = (extra: Record<string, unknown>) => ({
    ...placement,
    type: "signature",
    ...extra,
  });

  assert.equal(
    fieldPlacementListSchema.safeParse([
      field({ executionChoiceId: "c", executionOption: "Sole director" }),
      field({ executionChoiceId: "c", executionOption: "Two directors" }),
      field({}),
    ]).success,
    true,
  );
  assert.equal(
    fieldPlacementListSchema.safeParse([
      field({ executionChoiceId: "c", executionOption: "Sole director" }),
      field({
        executionChoiceId: "c",
        executionOption: "Two directors",
        signerId: "signer-2",
      }),
    ]).success,
    false,
  );
  // At most ten blocks in a choice.
  assert.equal(
    fieldPlacementListSchema.safeParse(
      Array.from({ length: 10 }, (_, index) =>
        field({
          executionChoiceId: "c",
          executionOption: `Block ${String(index + 1)}`,
        }),
      ),
    ).success,
    true,
  );
  assert.equal(
    fieldPlacementListSchema.safeParse(
      Array.from({ length: 11 }, (_, index) =>
        field({
          executionChoiceId: "c",
          executionOption: `Block ${String(index + 1)}`,
        }),
      ),
    ).success,
    false,
  );

  const radio = (extra: Record<string, unknown>) => ({
    ...placement,
    groupId: "g1",
    required: true,
    type: "radio",
    ...extra,
  });

  assert.equal(
    fieldPlacementListSchema.safeParse([
      radio({ executionChoiceId: "c", executionOption: "Individual" }),
      radio({ executionChoiceId: "c", executionOption: "Individual" }),
    ]).success,
    true,
  );
  assert.equal(
    fieldPlacementListSchema.safeParse([
      radio({ executionChoiceId: "c", executionOption: "Individual" }),
      radio({ executionChoiceId: "c", executionOption: "Sole director" }),
    ]).success,
    false,
  );
  assert.equal(
    fieldPlacementListSchema.safeParse([
      radio({ executionChoiceId: "c", executionOption: "Individual" }),
      radio({}),
    ]).success,
    false,
  );
});

test("a submission names the block chosen in each choice", () => {
  const base = { clientTimezoneOffsetMinutes: 0, fields: [] };

  assert.equal(signingSubmissionSchema.safeParse(base).success, true);
  assert.equal(
    signingSubmissionSchema.safeParse({
      ...base,
      executionChoices: [{ choiceId: "c", option: "Sole director" }],
    }).success,
    true,
  );
  assert.equal(
    signingSubmissionSchema.safeParse({
      ...base,
      executionChoices: [{ choiceId: "c", option: "" }],
    }).success,
    false,
  );
});

test("every block a signer can choose leaves them a Signature field", () => {
  const nameOnly = blockField("Individual", "execution", { type: "name" });

  // A block with only a name field, and no Signature field anywhere else.
  assert.deepEqual(
    findChoiceFieldProblem([blockField("Sole director"), nameOnly]),
    { kind: "execution_choice_signature", signerId },
  );
  // A Signature field outside the blocks is always left to sign.
  assert.equal(
    findChoiceFieldProblem([
      blockField("Sole director"),
      nameOnly,
      { required: true, signerId, type: "signature" },
    ]),
    null,
  );
  // One choice signed in every block is enough, whatever another holds.
  assert.equal(
    findChoiceFieldProblem([
      blockField("Sole director"),
      blockField("Two directors"),
      blockField("Witnessed", "witness", { type: "name" }),
      blockField("Not witnessed", "witness", { type: "date" }),
    ]),
    null,
  );
  // Two choices that each have a block without a signature: choosing both
  // of those leaves nothing to sign.
  assert.deepEqual(
    findChoiceFieldProblem([
      blockField("Sole director"),
      blockField("Individual", "execution", { type: "name" }),
      blockField("Witnessed", "witness"),
      blockField("Not witnessed", "witness", { type: "date" }),
    ]),
    { kind: "execution_choice_signature", signerId },
  );
  assert.match(
    describeChoiceFieldProblem(
      { kind: "execution_choice_signature", signerId },
      "Acme Pty Ltd",
    ),
    /no Signature field/,
  );
});

test("a submission may name as many choices as the document holds", () => {
  const executionChoices = Array.from({ length: 150 }, (_, index) => ({
    choiceId: `choice-${String(index)}`,
    option: "Sole director",
  }));

  assert.equal(
    signingSubmissionSchema.safeParse({
      clientTimezoneOffsetMinutes: 0,
      executionChoices,
      fields: [],
    }).success,
    true,
  );
});

test("a choice id named like an object property is not mistaken for a choice made", () => {
  for (const choiceId of [
    "constructor",
    "toString",
    "__proto__",
    "hasOwnProperty",
  ]) {
    const block = blockField("Sole director", choiceId);

    assert.equal(isApplicableField(block, new Map()), false, choiceId);
    assert.equal(isNotApplicableField(block, new Map()), false, choiceId);
    assert.equal(
      isApplicableField(block, new Map([[choiceId, "Sole director"]])),
      true,
      choiceId,
    );
  }
});
