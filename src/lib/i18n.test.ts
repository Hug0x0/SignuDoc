import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dateLocale,
  dictionaries,
  en,
  LANGUAGE_NAMES,
  t,
  translate,
  validateCatalogue,
  type Message,
} from "./i18n.ts";

test("catalogues reject unknown keys, empty text and changed placeholders; missing keys are reported", (context) => {
  for (const [language, catalogue] of Object.entries(dictionaries)) {
    const result = validateCatalogue(en, catalogue);
    assert.deepEqual(result.errors, []);
    context.diagnostic(
      `${language}: missing keys: ${result.missing.join(", ") || "none"}`,
    );
  }
  assert.deepEqual(validateCatalogue({ hello: "Hello {name}" }, {}).missing, [
    "hello",
  ]);
  for (const catalogue of [
    { unknown: "hello" },
    { hello: " " },
    { hello: "Hola" },
    { hello: "Hola {other}" },
  ] as Record<string, Message>[]) {
    assert.ok(
      validateCatalogue({ hello: "Hello {name}" }, catalogue).errors.length,
    );
  }
});

test("partial catalogues fall back to English and interpolate once", () => {
  assert.equal(
    translate({ hello: "Hello {name}" }, {}, "es", "hello", {
      name: "$& {name}",
    }),
    "Hello $& {name}",
  );
  assert.equal(
    t("es", "verify.codeSent", { email: "signer@example.com" }),
    "Se envió un código a signer@example.com.",
  );
});

test("plural rules select English and test-only Czech forms including fractions", () => {
  const source: Record<"signatures", Message> = {
    signatures: { one: "{count} signature", other: "{count} signatures" },
  };
  const cs = {
    signatures: {
      one: "{count} podpis",
      few: "{count} podpisy",
      many: "{count} podpisu",
      other: "{count} podpisů",
    },
  };
  assert.deepEqual(validateCatalogue(source, cs).errors, []);
  for (const [count, expected] of [
    [1, "1 podpis"],
    [2, "2 podpisy"],
    [5, "5 podpisů"],
    [1.5, "1.5 podpisu"],
  ] as const) {
    assert.equal(
      translate(source, cs, "cs", "signatures", { count }),
      expected,
    );
  }
  assert.equal(
    translate(source, {}, "en", "signatures", { count: 1 }),
    "1 signature",
  );
  assert.equal(
    translate(source, {}, "en", "signatures", { count: 2 }),
    "2 signatures",
  );
  assert.equal(
    translate(
      source,
      { signatures: { other: "{count} podpisů" } },
      "cs",
      "signatures",
      { count: 2 },
    ),
    "2 podpisů",
  );
});

test("Brazilian Portuguese translates every key but the built-in disclosure sections", () => {
  // Only the English legal starting text ships: an administrator writes the
  // Portuguese disclosure under Settings, Organization.
  assert.deepEqual(
    validateCatalogue(en, dictionaries["pt-BR"]).missing,
    ["covers", "needs", "paper", "using", "withdraw"]
      .flatMap((section) => [
        `disclosure.${section}.heading`,
        `disclosure.${section}.text`,
      ])
      .sort(
        (left, right) =>
          Object.keys(en).indexOf(left) - Object.keys(en).indexOf(right),
      ),
  );
  assert.equal(
    t("pt-BR", "email.invitation.subject", {
      sender: "Ana",
      title: "Contrato",
    }),
    "Ana pediu sua assinatura em “Contrato”",
  );
  assert.equal(
    t("pt-BR", "disclosure.consent"),
    "Li o aviso acima, consigo abrir e salvar arquivos PDF neste dispositivo e concordo em usar documentos e assinaturas eletrônicos para este documento.",
  );
  assert.equal(LANGUAGE_NAMES["pt-BR"], "Português (Brasil)");
  assert.equal(dateLocale("pt-BR"), "pt-BR");
});

test("Brazilian Portuguese plurals follow the pt-BR rules", () => {
  for (const [count, expected] of [
    [1, "1 campo obrigatório restante"],
    [2, "2 campos obrigatórios restantes"],
    [10, "10 campos obrigatórios restantes"],
  ] as const) {
    assert.equal(t("pt-BR", "live.remaining", { count }), expected);
  }
});
