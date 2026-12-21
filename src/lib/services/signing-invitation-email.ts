import { type Branding } from "../branding.ts";
import { formatDeadline } from "../envelope-deadline.ts";
import { type SignerLocale, t } from "../i18n.ts";
import { escapeHtml } from "../utils/html.ts";
import { withUserEmailLegalFooter } from "./email-legal-footer.ts";
import { type TransactionalEmailMessage } from "./email.ts";

type SigningInvitationEmailInput = {
  branding: Branding;
  envelopeTitle: string;
  /** The envelope's deadline, when it has one. */
  expiresAt?: number | null;
  /**
   * Sent in Part 11 mode: the signer opens it with their own account, so
   * the email must not say no account is needed.
   */
  part11?: boolean;
  /** An approver is asked to approve, not to sign. A signer by default. */
  role?: "approver" | "signer";
  /** The signer's language, fixed when sent. */
  locale: SignerLocale;
  senderName: string;
  /**
   * Another signer of the envelope has the same email address, such as a
   * couple with one inbox. The email then names who it is for, in its
   * subject and its text, so each person opens their own link.
   */
  sharedAddress?: boolean;
  signerEmail: string;
  signerName: string;
  signingUrl: string;
};

/** "This request expires on …", or nothing for an envelope with no deadline. */
export function buildDeadlineLine(
  expiresAt: number | null | undefined,
  locale: SignerLocale = "en",
): string | null {
  return typeof expiresAt === "number"
    ? t(locale, "email.deadlineLine", {
        date: formatDeadline(expiresAt, locale),
      })
    : null;
}

/** What the person is asked to do, in the invitation and the reminders. */
export function describeRequestedAction(
  role: "approver" | "signer" = "signer",
) {
  return role === "approver"
    ? {
        accountLine: "approve",
        linkText: "Review and approve or reject the document",
        noun: "approval",
        verb: "approve",
      }
    : {
        accountLine: "sign",
        linkText: "Review and sign the document",
        noun: "signature",
        verb: "sign",
      };
}

/**
 * The line about accounts. An ordinary envelope needs none. A Part 11
 * envelope is opened with the signer's own account (docs/part11, SIG-01).
 */
export function buildAccountLine(
  productName: string,
  accountLine: string,
  part11 = false,
  locale: SignerLocale = "en",
): string {
  const approving = accountLine === "approve";

  return part11
    ? t(locale, approving ? "approval.part11Account" : "email.part11Account", {
        product: productName,
      })
    : t(locale, approving ? "approval.noAccount" : "email.noAccount", {
        product: productName,
      });
}

/**
 * A subject that starts with the person's name when their address is
 * shared with another signer, so each finds their own email in the inbox.
 */
export function subjectForSigner(
  subject: string,
  signerName: string,
  sharedAddress = false,
  locale: SignerLocale = "en",
): string {
  return sharedAddress
    ? t(locale, "email.subjectForSigner", { name: signerName, subject })
    : subject;
}

/** Tells people who share an address which link is whose, or nothing. */
export function buildSharedAddressLine(
  signerName: string,
  sharedAddress = false,
  locale: SignerLocale = "en",
): string | null {
  return sharedAddress
    ? t(locale, "email.sharedAddressLine", { name: signerName })
    : null;
}

export function buildSigningInvitationEmail(
  input: SigningInvitationEmailInput,
): TransactionalEmailMessage {
  const { locale } = input;
  const { productName } = input.branding;
  const action = describeRequestedAction(input.role);
  const greeting = t(locale, "email.greeting", { name: input.signerName });
  const sentLine = t(locale, "email.invitation.sent", {
    sender: input.senderName,
    title: input.envelopeTitle,
    product: productName,
  });
  const subject = subjectForSigner(
    t(
      locale,
      input.role === "approver"
        ? "approval.invitation.subject"
        : "email.invitation.subject",
      {
        sender: input.senderName,
        title: input.envelopeTitle,
      },
    ),
    input.signerName,
    input.sharedAddress,
    locale,
  );
  const sharedAddressLine = buildSharedAddressLine(
    input.signerName,
    input.sharedAddress,
    locale,
  );
  const deadlineLine = buildDeadlineLine(input.expiresAt, locale);
  const cta = t(
    locale,
    input.role === "approver" ? "approval.cta" : "email.cta",
  );
  const accountLine = buildAccountLine(
    productName,
    action.accountLine,
    input.part11,
    locale,
  );
  const newestLink = t(locale, "email.newestLink");
  const textBody = [
    greeting,
    "",
    sentLine,
    "",
    t(locale, input.role === "approver" ? "approval.ctaText" : "email.ctaText"),
    input.signingUrl,
    ...(sharedAddressLine ? ["", sharedAddressLine] : []),
    ...(deadlineLine ? ["", deadlineLine] : []),
    "",
    accountLine,
    newestLink,
  ].join("\n");
  const htmlBody = [
    `<p>${escapeHtml(greeting)}</p>`,
    locale === "en"
      ? `<p>${escapeHtml(input.senderName)} sent you &ldquo;${escapeHtml(input.envelopeTitle)}&rdquo; through ${escapeHtml(productName)}.</p>`
      : `<p>${escapeHtml(sentLine)}</p>`,
    `<p><a href="${escapeHtml(input.signingUrl)}">${escapeHtml(cta)}</a></p>`,
    sharedAddressLine ? `<p>${escapeHtml(sharedAddressLine)}</p>` : "",
    deadlineLine ? `<p>${escapeHtml(deadlineLine)}</p>` : "",
    `<p>${escapeHtml(accountLine)}</p>`,
    `<p>${escapeHtml(newestLink)}</p>`,
  ].join("");
  const legalFooter = withUserEmailLegalFooter(
    {
      htmlBody,
      locale,
      textBody,
    },
    input.branding,
  );

  return {
    htmlBody: legalFooter.htmlBody,
    subject,
    template: "signing_invitation",
    textBody: legalFooter.textBody,
    to: input.signerEmail,
  };
}
