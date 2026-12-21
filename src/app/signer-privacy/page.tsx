import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { PublicDocumentShell } from "@/components/layout/public-document-shell";
import { SIGNER_LANGUAGES, t, type SignerLocale } from "@/lib/i18n";
import { STALE_DRAFT_RETENTION_DAYS } from "@/lib/retention";
import { ServiceConfigurationError } from "@/lib/services/service-config";
import {
  getSettings,
  resolveSettings,
  type ResolvedSettings,
} from "@/lib/settings";
import { resolveSignerPrivacyPage } from "@/lib/signer-privacy";
import { isHostedMode } from "@/lib/utils/env";

async function loadSignerPrivacySettings(): Promise<ResolvedSettings> {
  try {
    return await getSettings();
  } catch (error) {
    if (error instanceof ServiceConfigurationError) {
      return resolveSettings(null);
    }

    throw error;
  }
}

// A GDPR Article 13 notice for signers, built from the install's settings.
// Shown in the footer when the organization has not linked its own privacy
// policy. The organization remains the controller and should check it.

type PrivacyProps = { searchParams: Promise<{ language?: string }> };
async function privacyLocale(props: PrivacyProps): Promise<SignerLocale> {
  const { language } = await props.searchParams;
  return SIGNER_LANGUAGES.find((code) => code === language) ?? "en";
}
export async function generateMetadata(props: PrivacyProps): Promise<Metadata> {
  const locale = await privacyLocale(props);

  return {
    description: t(locale, "privacy.description"),
    title: t(locale, "privacy.title"),
  };
}

export default async function SignerPrivacyPage(props: PrivacyProps) {
  await connection();

  if (isHostedMode()) {
    redirect("/privacy");
  }

  const settings = await loadSignerPrivacySettings();
  const resolved = resolveSignerPrivacyPage(settings);

  if (resolved.kind === "redirect") {
    redirect(resolved.destination);
  }

  const { notice } = resolved;
  const locale = await privacyLocale(props);
  const organization =
    settings.organizationName?.trim() ||
    t(locale, "privacy.fallbackOrganization");
  const contact = notice.contact;
  const retention = settings.retentionDays
    ? t(locale, "privacy.retention.days", { days: settings.retentionDays })
    : t(locale, "privacy.retention.untilDeleted");
  const { hosting, storage } = notice.deployment;
  const recipientsKey =
    hosting === "vercel"
      ? storage === "blob"
        ? "privacy.recipients.vercelBlob"
        : "privacy.recipients.vercelStorage"
      : storage === "blob"
        ? "privacy.recipients.selfHostedBlob"
        : "privacy.recipients.selfHostedLocal";

  return (
    <PublicDocumentShell
      locale={locale}
      description={t(locale, "privacy.intro", { organization })}
      lastUpdated="2026-11-13"
      title={t(locale, "privacy.title")}
    >
      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          {t(locale, "privacy.responsible.heading")}
        </h2>
        <p>
          {t(locale, "privacy.responsible.body", { organization })}{" "}
          {contact ? (
            <>
              {t(locale, "privacy.responsible.contactLead")}{" "}
              <a className="underline" href={contact.href}>
                {contact.address}
              </a>
              {t(locale, "privacy.responsible.contactTail")}
            </>
          ) : (
            t(locale, "privacy.responsible.noContact")
          )}
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          {t(locale, "privacy.collected.heading")}
        </h2>
        <ul className="list-disc space-y-2 pl-6">
          <li>{t(locale, "privacy.collected.name")}</li>
          <li>{t(locale, "privacy.collected.entries")}</li>
          <li>{t(locale, "privacy.collected.evidence")}</li>
          <li>{t(locale, "privacy.collected.emails")}</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          {t(locale, "privacy.basis.heading")}
        </h2>
        <p>{t(locale, "privacy.basis.body")}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          {t(locale, "privacy.recipients.heading")}
        </h2>
        <p>{t(locale, recipientsKey, { organization })}</p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          {t(locale, "privacy.retention.heading")}
        </h2>
        <p>
          {retention}{" "}
          {t(locale, "privacy.retention.drafts", {
            days: STALE_DRAFT_RETENTION_DAYS,
          })}
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-extrabold tracking-[-0.02em] text-(--fg)">
          {t(locale, "privacy.rights.heading")}
        </h2>
        <p>{t(locale, "privacy.rights.body", { organization })}</p>
      </section>
    </PublicDocumentShell>
  );
}
