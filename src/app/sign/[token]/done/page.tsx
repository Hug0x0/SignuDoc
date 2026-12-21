import { SigningDoneShell } from "@/components/signing/signing-done-shell";
import { SigningStateScreen } from "@/components/signing/signing-state-screen";
import { t, type SignerLocale } from "@/lib/i18n";
import { getSigningLanguageForToken } from "@/lib/signing";

type SignDonePageProps = {
  params: Promise<{ token: string }>;
  searchParams?: Promise<{
    approved?: string | string[];
    status?: string | string[];
    title?: string | string[];
  }>;
};

export default async function SignDonePage({
  params,
  searchParams,
}: SignDonePageProps) {
  const { token } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  // English if the stored language cannot be read: a signer who just signed
  // still gets their done page.
  let locale: SignerLocale = "en";

  try {
    locale = await getSigningLanguageForToken(token);
  } catch {
    // Nothing to add: the page renders below in the language it has.
  }

  const status = Array.isArray(resolvedSearchParams?.status)
    ? resolvedSearchParams.status[0]
    : resolvedSearchParams?.status;

  if (status === "voided") {
    return (
      <SigningStateScreen
        description={t(locale, "state.voided.description")}
        locale={locale}
        title={t(locale, "state.voided.title")}
      />
    );
  }

  if (status === "declined") {
    return (
      <SigningStateScreen
        description={t(locale, "state.declined.description")}
        locale={locale}
        title={t(locale, "state.declined.title")}
      />
    );
  }

  const envelopeTitle = Array.isArray(resolvedSearchParams?.title)
    ? resolvedSearchParams.title[0]
    : resolvedSearchParams?.title;

  return (
    <SigningDoneShell
      approved={resolvedSearchParams?.approved === "1"}
      envelopeTitle={envelopeTitle}
      locale={locale}
    />
  );
}
