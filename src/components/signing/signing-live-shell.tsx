"use client";

import { ChevronDownIcon, DownloadIcon } from "lucide-react";
import Image from "next/image";
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";

import {
  PdfPageCanvas,
  type PdfPageRenderState,
} from "@/components/envelopes/pdf-page-canvas";
import { Brand } from "@/components/layout/brand";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
} from "@/components/layout/nav-items";
import { PublicLegalFooter } from "@/components/layout/public-legal-links";
import {
  type DateFormat,
  dateFormats,
  formatSigningDate,
} from "@/lib/signing-date";
import {
  beginDocumentPanGesture,
  clampDocumentZoomLevel,
  DEFAULT_DOCUMENT_ZOOM_LEVEL,
  DocumentZoomControls,
  endDocumentPanGesture,
  moveDocumentPanGesture,
  type DocumentPanGesture,
  DOCUMENT_ZOOM_STEP,
} from "@/components/shared/document-viewport";
import { FieldShell, ShellButton } from "@/components/shared/form-shell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { FittedFieldText } from "@/components/ui/fitted-field-text";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  SignatureModeTabs,
  type SignatureMode,
  type SignatureModeTabsPrimitives,
} from "@/components/signing/signature-mode-tabs";
import { SigningStateScreen } from "@/components/signing/signing-state-screen";
import {
  type SigningCurrentField,
  type SigningPayload,
  type SigningVisibleField,
} from "@/lib/schemas/signing";
import { type SigningSubmission } from "@/lib/schemas/field";
import { MAX_DECLINE_REASON_LENGTH } from "@/lib/schemas/signer";
import {
  countAnswerableFields,
  describeCheckboxGroupProblem,
  describeSelectionRule,
  isGroupedCheckbox,
  isNumberEntry,
  judgeCheckboxGroups,
  selectionBounds,
} from "@/lib/field-choices";
import { typedSignatureFontFamily } from "@/app/fonts";
import { getInitials } from "@/lib/initials";
import {
  SignatureImageError,
  signatureImageFromFile,
} from "@/lib/signature-image";
import { truncateToWholeCharacters } from "@/lib/text-truncate";
import { postToEmbedParent } from "./embed-parent-message";
import { type SignerLocale, t } from "@/lib/i18n";

const typedSignatureFont = typedSignatureFontFamily;

type SignatureEntry = {
  imageDataUrl?: string | null;
  /** Where an image came from; all of them are submitted as drawn. */
  imageSource?: "drawn" | "saved" | "uploaded";
  inputMethod: "drawn" | "typed";
  remember?: boolean;
  value: string;
};

type SignatureModalState = {
  fieldId: string;
  mode: SignatureMode;
  type: "initials" | "signature";
};

type ReusableSignatureEntries = Record<
  SignatureModalState["type"],
  SignatureEntry | null
>;

type PositionedSigningField = {
  height: string;
  left: string;
  top: string;
  width: string;
};

/** What a signer sees once their decline is recorded. */
export const declinedConfirmation = {
  description:
    "Your decline has been recorded. No further action is needed, and this link no longer opens the document.",
  title: "You declined to sign",
};
/** What an approver sees once their rejection is recorded. */
export const rejectedConfirmation = {
  description:
    "Your rejection has been recorded and the sender has been told. No further action is needed, and this link no longer opens the document.",
  title: "You rejected this document",
};
const compactFieldHeightThreshold = 0.045;
const compactFieldWidthThreshold = 0.12;

function getSignerInitials(name: string): string {
  return getInitials(name, { max: 4 });
}

function getFieldFrame(field: SigningCurrentField | SigningVisibleField) {
  return {
    height: `${field.height * 100}%`,
    left: `${field.x * 100}%`,
    top: `${field.y * 100}%`,
    width: `${field.width * 100}%`,
  } satisfies PositionedSigningField;
}

function shouldShowInlineFieldLabel(
  field: Pick<SigningCurrentField | SigningVisibleField, "height" | "width">,
) {
  return (
    field.width >= compactFieldWidthThreshold &&
    field.height >= compactFieldHeightThreshold
  );
}

function getCanvasFieldLabel(
  field: Pick<SigningCurrentField | SigningVisibleField, "label" | "type">,
  locale: SignerLocale,
) {
  if (field.label?.trim()) {
    return field.label;
  }

  switch (field.type) {
    case "signature":
      return t(locale, "field.canvas.signature");
    case "initials":
      return t(locale, "field.canvas.initials");
    case "date":
      return t(locale, "field.canvas.date");
    case "name":
      return t(locale, "field.canvas.name");
    case "text":
      return t(locale, "field.canvas.text");
    case "checkbox":
      return t(locale, "field.canvas.checkbox");
    case "number":
      return t(locale, "field.canvas.number");
    case "dropdown":
      return t(locale, "field.canvas.dropdown");
    case "radio":
      return t(locale, "field.canvas.radio");
    default:
      return t(locale, "field.canvas.fallback");
  }
}

function getSignatureFieldType(
  field: Pick<SigningCurrentField, "type">,
): SignatureModalState["type"] | null {
  if (field.type === "initials" || field.type === "signature") {
    return field.type;
  }

  return null;
}

function getFieldLabel(
  field: Pick<SigningCurrentField, "label" | "type">,
  locale: SignerLocale,
): string {
  if (field.label?.trim()) {
    return field.label;
  }

  switch (field.type) {
    case "signature":
      return t(locale, "field.label.signature");
    case "initials":
      return t(locale, "field.label.initials");
    case "date":
      return t(locale, "field.label.date");
    case "name":
      return t(locale, "field.label.name");
    case "text":
      return t(locale, "field.label.text");
    case "checkbox":
      return t(locale, "field.label.checkbox");
    case "number":
      return t(locale, "field.label.number");
    case "dropdown":
      return t(locale, "field.label.dropdown");
    case "radio":
      return t(locale, "field.label.radio");
    default:
      return t(locale, "field.label.fallback");
  }
}

/** The values the signer has entered so far, by field. */
type EnteredValues = {
  /** Checkboxes and radio buttons. */
  checkboxValues: Record<string, boolean>;
  signatureValues: Record<string, SignatureEntry>;
  /** Text, number and dropdown fields. */
  textValues: Record<string, string>;
};

/** The radio buttons that are answered together with this one. */
function getRadioGroup(
  field: SigningCurrentField,
  fields: readonly SigningCurrentField[],
) {
  return fields.filter(
    (other) =>
      other.type === "radio" &&
      (other.id === field.id ||
        (field.groupId !== undefined && other.groupId === field.groupId)),
  );
}

/** The checkboxes that are answered together with this one. */
function getCheckboxGroup(
  field: SigningCurrentField,
  fields: readonly SigningCurrentField[],
) {
  return fields.filter(
    (other) =>
      other.type === "checkbox" &&
      (other.id === field.id ||
        (field.groupId !== undefined && other.groupId === field.groupId)),
  );
}

/**
 * How many boxes of this checkbox's group are ticked, and how few and how
 * many its rule allows.
 */
function getCheckboxGroupState(
  field: SigningCurrentField,
  fields: readonly SigningCurrentField[],
  checkboxValues: Record<string, boolean>,
) {
  const group = getCheckboxGroup(field, fields);
  const ticked = group.filter((box) => checkboxValues[box.id]).length;

  return {
    ...selectionBounds(
      field.selectionRule ?? "at_least",
      field.selectionCount,
      group.length,
    ),
    ticked,
  };
}

/** A grouped checkbox whose group has more boxes ticked than its rule allows. */
function isOverfilledCheckbox(
  field: SigningCurrentField,
  fields: readonly SigningCurrentField[],
  checkboxValues: Record<string, boolean>,
) {
  if (!isGroupedCheckbox(field)) {
    return false;
  }

  const { max, ticked } = getCheckboxGroupState(field, fields, checkboxValues);

  return ticked > max;
}

function withoutKey(record: Record<string, number>, key: string) {
  if (!(key in record)) {
    return record;
  }

  const next = { ...record };

  delete next[key];

  return next;
}

function describeTooLongAnswer(maxCharacters: number, locale: SignerLocale) {
  return t(locale, "live.answerTooLong", { max: maxCharacters });
}

/** A number field holding something that is not a number. */
function hasInvalidNumber(
  field: SigningCurrentField,
  textValues: Record<string, string>,
) {
  const value = (textValues[field.id] ?? "").trim();

  return field.type === "number" && value.length > 0 && !isNumberEntry(value);
}

// Typed answers are checked against their box on the document while the
// signer types, the same way signing checks them when they finish.
function isTypedAnswerField(field: SigningCurrentField): boolean {
  return field.type === "text" || field.type === "number";
}

function getSummaryLabel(field: SigningCurrentField, locale: SignerLocale) {
  switch (field.type) {
    case "signature":
      return t(locale, "field.summary.signature");
    case "initials":
      return t(locale, "field.summary.initials");
    case "date":
      return t(locale, "field.summary.date");
    case "name":
      return t(locale, "field.summary.name");
    case "text":
      return t(locale, "field.summary.text");
    case "checkbox":
      return t(
        locale,
        isGroupedCheckbox(field)
          ? "field.summary.checkboxes"
          : "field.summary.checkbox",
      );
    case "number":
      return t(locale, "field.summary.number");
    case "dropdown":
      return t(locale, "field.summary.dropdown");
    case "radio":
      return t(locale, "field.summary.radio");
    default:
      return t(locale, "field.summary.fallback");
  }
}

function isActionSummaryField(field: SigningCurrentField) {
  if (field.type === "signature" || field.type === "initials") {
    return true;
  }

  if (
    field.type === "text" ||
    field.type === "number" ||
    field.type === "dropdown"
  ) {
    return true;
  }

  // A checkbox group is listed whatever its rule, so the signer sees it.
  if (isGroupedCheckbox(field)) {
    return true;
  }

  if (field.type === "checkbox" || field.type === "radio") {
    return field.required;
  }

  return false;
}

function getCompletionValue(
  field: SigningCurrentField,
  fields: readonly SigningCurrentField[],
  {
    checkboxValues,
    localDateLabels,
    locale,
    signatureValues,
    signerName,
    textValues,
  }: EnteredValues & {
    localDateLabels: Record<DateFormat, string>;
    locale: SignerLocale;
    signerName: string;
  },
) {
  if (field.type === "signature" || field.type === "initials") {
    return signatureValues[field.id]?.value ?? t(locale, "live.tapToSign");
  }

  if (field.type === "name") {
    return signerName;
  }

  if (field.type === "text") {
    return textValues[field.id]?.trim() || t(locale, "live.enterText");
  }

  if (field.type === "number") {
    return hasInvalidNumber(field, textValues)
      ? t(locale, "live.notANumber")
      : textValues[field.id]?.trim() || t(locale, "live.enterANumber");
  }

  if (field.type === "dropdown") {
    return textValues[field.id]?.trim() || t(locale, "live.chooseOne");
  }

  if (isGroupedCheckbox(field)) {
    const { ticked } = getCheckboxGroupState(field, fields, checkboxValues);

    return t(locale, "live.groupProgress", {
      count: ticked,
      rule: describeSelectionRule(
        field.selectionRule ?? "at_least",
        field.selectionCount,
        locale,
      ),
    });
  }

  if (field.type === "checkbox") {
    // Only required checkboxes are listed, so an unticked one is still to
    // do (issue #214).
    return checkboxValues[field.id]
      ? t(locale, "live.checked")
      : field.required
        ? t(locale, "live.tickTheBox")
        : t(locale, "live.optional");
  }

  if (field.type === "radio") {
    const chosen = getRadioGroup(field, fields).find(
      (button) => checkboxValues[button.id],
    );

    return chosen ? getFieldLabel(chosen, locale) : t(locale, "live.chooseOne");
  }

  return localDateLabels[field.dateFormat ?? "date"];
}

function isFieldComplete(
  field: SigningCurrentField,
  fields: readonly SigningCurrentField[],
  { checkboxValues, signatureValues, textValues }: EnteredValues,
) {
  if (field.type === "signature" || field.type === "initials") {
    return Boolean(signatureValues[field.id]?.value);
  }

  if (field.type === "number" && hasInvalidNumber(field, textValues)) {
    return false;
  }

  if (
    field.type === "text" ||
    field.type === "number" ||
    field.type === "dropdown"
  ) {
    if (!field.required) {
      return true;
    }

    return (textValues[field.id] ?? "").trim().length > 0;
  }

  if (isGroupedCheckbox(field)) {
    const { max, min, ticked } = getCheckboxGroupState(
      field,
      fields,
      checkboxValues,
    );

    return ticked >= min && ticked <= max;
  }

  if (field.type === "checkbox") {
    if (!field.required) {
      return true;
    }

    return Boolean(checkboxValues[field.id]);
  }

  if (field.type === "radio") {
    if (!field.required) {
      return true;
    }

    // One chosen button answers for the whole group.
    return getRadioGroup(field, fields).some(
      (button) => checkboxValues[button.id],
    );
  }

  return true;
}

function getVisibleFieldValue(
  field: SigningVisibleField,
  locale: SignerLocale,
) {
  if (field.type === "checkbox" || field.type === "radio") {
    return field.checked
      ? t(locale, "live.checked")
      : t(locale, "live.unchecked");
  }

  return field.value?.trim() || getFieldLabel(field, locale);
}

function buildSigningSubmissionPayload(
  record: SigningPayload,
  { checkboxValues, signatureValues, textValues }: EnteredValues,
): SigningSubmission {
  const fields: SigningSubmission["fields"] = [];

  for (const field of record.currentSignerFields) {
    if (field.type === "signature" || field.type === "initials") {
      const entry = signatureValues[field.id];

      if (!entry) {
        continue;
      }

      if (entry.inputMethod === "drawn" && entry.imageDataUrl) {
        fields.push({
          fieldId: field.id,
          imageDataUrl: entry.imageDataUrl,
          inputMethod: "drawn",
          type: field.type,
        });
        continue;
      }

      fields.push({
        fieldId: field.id,
        inputMethod: "typed",
        type: field.type,
        value: entry.value,
      });
      continue;
    }

    if (
      field.type === "text" ||
      field.type === "number" ||
      field.type === "dropdown"
    ) {
      const value = textValues[field.id]?.trim();

      if (value) {
        fields.push({
          fieldId: field.id,
          type: field.type,
          value,
        });
      }

      continue;
    }

    if (field.type === "checkbox" || field.type === "radio") {
      fields.push({
        checked: Boolean(checkboxValues[field.id]),
        fieldId: field.id,
        type: field.type,
      });
    }
  }

  const remembered = record.currentSignerFields.find(
    (field) =>
      field.type === "signature" &&
      signatureValues[field.id]?.remember &&
      signatureValues[field.id]?.imageDataUrl,
  );

  return {
    clientTimezoneOffsetMinutes: new Date().getTimezoneOffset(),
    fields,
    ...(remembered ? { rememberSignatureFieldId: remembered.id } : {}),
  };
}

/** Why a signer came back from their signing provider without signing. */
export type ProviderSignatureProblem =
  "cancelled" | "expired" | "failed" | "name";

function describeProviderProblem(
  problem: ProviderSignatureProblem,
  providerName: string,
  locale: SignerLocale,
): string {
  switch (problem) {
    case "cancelled":
      return t(locale, "providerProblem.cancelled", {
        provider: providerName,
      });
    case "expired":
      return t(locale, "providerProblem.expired");
    case "name":
      return t(locale, "providerProblem.name", { provider: providerName });
    default:
      return t(locale, "providerProblem.failed", { provider: providerName });
  }
}

function entryMode(entry: SignatureEntry | null | undefined) {
  return entry ? (entry.imageSource ?? entry.inputMethod) : null;
}

export function SigningLiveShell({
  embedOrigin = null,
  locale = "en",
  record,
  savedSignature: initialSavedSignature = null,
  signatureProblem = null,
  canRememberSignature = false,
}: {
  /** The site framing an embedded signing page, told when it is done. */
  embedOrigin?: string | null;
  locale?: SignerLocale;
  record: SigningPayload;
  savedSignature?: string | null;
  signatureProblem?: ProviderSignatureProblem | null;
  canRememberSignature?: boolean;
}) {
  const savedSignature = initialSavedSignature;
  const [hasDeclined, setHasDeclined] = useState(false);
  const [activePage, setActivePage] = useState(
    record.currentSignerFields[0]?.page ??
      record.visibleFields[0]?.page ??
      record.pages[0]?.pageNumber ??
      1,
  );
  const [checkboxValues, setCheckboxValues] = useState<Record<string, boolean>>(
    {},
  );
  const [consentedAt, setConsentedAt] = useState(record.consentedAt);
  const [isConsentChecked, setIsConsentChecked] = useState(false);
  const [isSavingConsent, setIsSavingConsent] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [isDeclineDialogOpen, setIsDeclineDialogOpen] = useState(false);
  const [isDeclining, setIsDeclining] = useState(false);
  const [isFinishDialogOpen, setIsFinishDialogOpen] = useState(false);
  const [isDocumentPanning, setIsDocumentPanning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Part 11 envelopes: the signer's email address and password, given again
  // for this signature, and their confirmation of what it means.
  const [reauthEmail, setReauthEmail] = useState("");
  const [reauthPassword, setReauthPassword] = useState("");
  const [isMeaningConfirmed, setIsMeaningConfirmed] = useState(false);
  const part11 = record.part11 ?? null;
  // Signed with a certificate in the signer's own name: Finish goes to the
  // signing provider, which signs, then sends the signer back.
  const providerSignature = record.providerSignature ?? null;
  // An approver reviews the document and approves or rejects it. They have
  // no fields, and Finish and Decline become Approve and Reject.
  const isApprover = record.signer.role === "approver";
  const needsConsent = consentedAt === null;
  // The install chose to ask in the Finish dialog. Approvers, Part 11 and
  // certificate signatures still agree before the document opens.
  const consentAtFinish =
    record.disclosure.atFinish && !isApprover && !part11 && !providerSignature;
  const needsConsentAtFinish = needsConsent && consentAtFinish;
  const isReauthReady =
    part11 === null ||
    (isMeaningConfirmed &&
      reauthEmail.trim().length > 0 &&
      reauthPassword.length > 0);
  const [pdfRenderState, setPdfRenderState] =
    useState<PdfPageRenderState>("loading");
  const [signatureValues, setSignatureValues] = useState<
    Record<string, SignatureEntry>
  >({});
  const [reusableSignatureEntries, setReusableSignatureEntries] =
    useState<ReusableSignatureEntries>({
      initials: null,
      signature: null,
    });
  const [signatureModal, setSignatureModal] =
    useState<SignatureModalState | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [textValues, setTextValues] = useState<Record<string, string>>({});
  // Text answers too long for their box on the finished document, with how
  // many characters would fit. Checked on the server as the signer types,
  // with the fonts the document is drawn with.
  const [tooLongAnswers, setTooLongAnswers] = useState<Record<string, number>>(
    {},
  );
  const checkedAnswersRef = useRef<Record<string, string>>({});
  const latestTextValuesRef = useRef(textValues);
  const [drawnSignatureVersion, setDrawnSignatureVersion] = useState(0);
  const [zoomLevel, setZoomLevel] = useState(DEFAULT_DOCUMENT_ZOOM_LEVEL);
  // What each kind of date field will stamp. A time is kept current while
  // the signer reads; the stamp itself is the moment they finish.
  const [signingNow, setSigningNow] = useState(() => Date.now());
  const showsTime = record.currentSignerFields.some(
    (field) => field.type === "date" && (field.dateFormat ?? "date") !== "date",
  );
  const localDateLabels = Object.fromEntries(
    dateFormats.map((format) => [
      format,
      formatSigningDate(
        signingNow,
        new Date(signingNow).getTimezoneOffset(),
        format,
        locale,
      ),
    ]),
  ) as Record<DateFormat, string>;

  useEffect(() => {
    if (!showsTime) {
      return;
    }

    const timer = window.setInterval(() => setSigningNow(Date.now()), 15_000);

    return () => window.clearInterval(timer);
  }, [showsTime]);
  const paperGridRef = useRef<HTMLDivElement | null>(null);
  const documentPanGestureRef = useRef<DocumentPanGesture | null>(null);

  const activePageRecord =
    record.pages.find((page) => page.pageNumber === activePage) ??
    record.pages[0];
  const pageCurrentFields = record.currentSignerFields.filter(
    (field) => field.page === activePage,
  );
  const pageVisibleFields = record.visibleFields.filter(
    (field) => field.page === activePage,
  );
  const enteredValues: EnteredValues = {
    checkboxValues,
    signatureValues,
    textValues,
  };
  // Nothing the signer enters is saved until Finish, so leaving or
  // reloading the page first would lose it. The browser asks before that
  // happens (issue #99). Finishing or declining leaves on purpose.
  const hasUnsubmittedEntries =
    !hasDeclined &&
    (Object.keys(signatureValues).length > 0 ||
      Object.values(textValues).some((value) => value.trim().length > 0) ||
      Object.values(checkboxValues).some(Boolean));
  const leavingOnPurposeRef = useRef(false);

  useEffect(() => {
    if (!hasUnsubmittedEntries) {
      return;
    }

    function warnBeforeLeaving(event: BeforeUnloadEvent) {
      if (leavingOnPurposeRef.current) {
        return;
      }

      event.preventDefault();
      // Older browsers ask only when this is set.
      event.returnValue = " ";
    }

    // Coming back to this page with the browser's Back button (after a
    // signing provider's redirect, say) restores it as it was left, so the
    // signer is asked again before a later reload.
    function askAgainOnReturn(event: PageTransitionEvent) {
      if (event.persisted) {
        leavingOnPurposeRef.current = false;
      }
    }

    window.addEventListener("beforeunload", warnBeforeLeaving);
    window.addEventListener("pageshow", askAgainOnReturn);

    return () => {
      window.removeEventListener("beforeunload", warnBeforeLeaving);
      window.removeEventListener("pageshow", askAgainOnReturn);
    };
  }, [hasUnsubmittedEntries]);
  // A group of radio buttons or of checkboxes is one question: it is listed
  // and counted once.
  const seenGroups = new Set<string>();
  const actionSummaryFields = record.currentSignerFields.filter((field) => {
    if (!isActionSummaryField(field)) {
      return false;
    }

    if (
      (field.type !== "radio" && field.type !== "checkbox") ||
      field.groupId === undefined
    ) {
      return true;
    }

    if (seenGroups.has(field.groupId)) {
      return false;
    }

    seenGroups.add(field.groupId);

    return true;
  });
  const remainingFields = countAnswerableFields(
    record.currentSignerFields,
    (field) =>
      field.required &&
      !isFieldComplete(field, record.currentSignerFields, enteredValues),
  );
  // An optional number field may be left empty, but not filled with
  // something that is not a number.
  const invalidNumberCount = record.currentSignerFields.filter((field) =>
    hasInvalidNumber(field, textValues),
  ).length;
  const tooLongFields = record.currentSignerFields.filter(
    (field) =>
      isTypedAnswerField(field) && tooLongAnswers[field.id] !== undefined,
  );
  // A checkbox group with more boxes ticked than its rule allows. Too few
  // ticked in a required group is counted with the remaining fields.
  const checkboxGroupProblem = judgeCheckboxGroups(
    record.currentSignerFields,
    (field) => Boolean(checkboxValues[field.id]),
  );
  const overfilledCheckboxGroup =
    checkboxGroupProblem?.kind === "too_many" ? checkboxGroupProblem : null;
  const canFinish =
    remainingFields === 0 &&
    invalidNumberCount === 0 &&
    tooLongFields.length === 0 &&
    checkboxGroupProblem === null;
  const isInvalidEntry = (field: SigningCurrentField) =>
    hasInvalidNumber(field, textValues) ||
    (isTypedAnswerField(field) && tooLongAnswers[field.id] !== undefined) ||
    isOverfilledCheckbox(field, record.currentSignerFields, checkboxValues);
  const requiredFieldCount = countAnswerableFields(
    record.currentSignerFields,
    (field) => field.required,
  );
  const completionPercent =
    requiredFieldCount === 0
      ? 100
      : Math.round(
          ((requiredFieldCount - remainingFields) / requiredFieldCount) * 100,
        );
  const isDocumentReady = pdfRenderState === "ready";

  useEffect(() => {
    latestTextValuesRef.current = textValues;

    const changed = record.currentSignerFields.filter(
      (field) =>
        isTypedAnswerField(field) &&
        (textValues[field.id] ?? "").trim() !==
          (checkedAnswersRef.current[field.id] ?? ""),
    );

    if (changed.length === 0) {
      return;
    }

    // After a pause in typing, not on every key.
    const timer = window.setTimeout(() => {
      for (const field of changed) {
        const value = (textValues[field.id] ?? "").trim();

        checkedAnswersRef.current[field.id] = value;

        if (!value) {
          setTooLongAnswers((current) => withoutKey(current, field.id));
          continue;
        }

        const isStillCurrent = () =>
          (latestTextValuesRef.current[field.id] ?? "").trim() === value;
        // A check that could not be made leaves no warning, so it never
        // keeps Finish off: signing makes the same check when they finish.
        // The answer is checked again the next time it changes.
        const giveUp = () => {
          if (checkedAnswersRef.current[field.id] === value) {
            delete checkedAnswersRef.current[field.id];
          }

          if (isStillCurrent()) {
            setTooLongAnswers((current) => withoutKey(current, field.id));
          }
        };

        void fetch(record.fieldFitUrl, {
          body: JSON.stringify({ fieldId: field.id, value }),
          headers: { "content-type": "application/json" },
          method: "POST",
        })
          .then(async (response) => {
            const payload = (await response.json().catch(() => null)) as {
              fits?: boolean;
              maxCharacters?: number;
            } | null;

            if (!response.ok || !payload) {
              giveUp();
              return;
            }

            // An answer changed since is checked again on its own.
            if (!isStillCurrent()) {
              return;
            }

            const maxCharacters =
              payload.fits === false &&
              typeof payload.maxCharacters === "number"
                ? payload.maxCharacters
                : null;

            setTooLongAnswers((current) =>
              maxCharacters === null
                ? withoutKey(current, field.id)
                : { ...current, [field.id]: maxCharacters },
            );

            // Opened before the answer was found too long: back to the
            // page, where the box and the panel say what to shorten.
            if (maxCharacters !== null) {
              setIsFinishDialogOpen(false);
            }
          })
          .catch(giveUp);
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [record.currentSignerFields, record.fieldFitUrl, textValues]);

  function applyZoomLevel(nextZoomLevel: number) {
    if (nextZoomLevel <= DEFAULT_DOCUMENT_ZOOM_LEVEL) {
      setIsDocumentPanning(false);
      documentPanGestureRef.current = null;
    }

    setZoomLevel(nextZoomLevel);
  }

  function handleSignatureFieldClick(field: SigningCurrentField) {
    const fieldType = getSignatureFieldType(field);

    if (!fieldType) {
      return;
    }

    const existingFieldEntry = signatureValues[field.id];
    const reusableEntry = reusableSignatureEntries[fieldType];

    setDrawnSignatureVersion(0);
    setSubmitError(null);

    if (!existingFieldEntry && reusableEntry) {
      setSignatureValues((current) => ({
        ...current,
        // The field it came from already carries any choice to save it.
        [field.id]: { ...reusableEntry, remember: false },
      }));
      return;
    }

    setSignatureModal({
      fieldId: field.id,
      mode:
        entryMode(existingFieldEntry ?? reusableEntry) ??
        (savedSignature && fieldType === "signature" ? "saved" : "typed"),
      type: fieldType,
    });
  }

  async function handleFinishSigning() {
    if (
      !canFinish ||
      isSubmitting ||
      !isReauthReady ||
      (needsConsentAtFinish && !isConsentChecked)
    ) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (needsConsentAtFinish && !(await handleConsent())) {
        setIsSubmitting(false);
        return;
      }

      const response = await fetch(
        isApprover && record.approveUrl
          ? record.approveUrl
          : (providerSignature?.startUrl ?? record.submitUrl),
        {
          body: JSON.stringify(
            isApprover
              ? {
                  clientTimezoneOffsetMinutes: new Date().getTimezoneOffset(),
                }
              : {
                  ...buildSigningSubmissionPayload(record, enteredValues),
                  ...(part11
                    ? {
                        reauthentication: {
                          email: reauthEmail,
                          meaningConfirmed: true,
                          password: reauthPassword,
                        },
                      }
                    : {}),
                },
          ),
          headers: {
            "content-type": "application/json",
          },
          method: "POST",
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        redirectPath?: string;
        redirectUrl?: string;
        state?: string;
      } | null;

      if (!response.ok) {
        if (payload?.state) {
          leavingOnPurposeRef.current = true;
          window.location.reload();
          return;
        }

        setSubmitError(payload?.error ?? t(locale, "live.defaultSubmitError"));
        setReauthPassword("");
        setIsSubmitting(false);
        return;
      }

      if (providerSignature && !isApprover) {
        if (!payload?.redirectUrl) {
          setSubmitError(t(locale, "live.defaultSubmitError"));
          setIsSubmitting(false);
          return;
        }

        leavingOnPurposeRef.current = true;
        window.location.assign(payload.redirectUrl);
        return;
      }

      const fallbackRedirectPath = `${window.location.pathname.replace(/\/$/, "")}/done?title=${encodeURIComponent(record.envelopeTitle)}`;

      if (embedOrigin) {
        postToEmbedParent(embedOrigin, {
          envelopeId: record.envelopeId,
          signerId: record.signer.id,
          type: "signudoc:signed",
        });
      }

      leavingOnPurposeRef.current = true;
      window.location.assign(payload?.redirectPath ?? fallbackRedirectPath);
    } catch {
      setSubmitError(t(locale, "live.defaultSubmitError"));
      setIsSubmitting(false);
    }
  }

  async function handleConsent() {
    setIsSavingConsent(true);
    setConsentError(null);

    try {
      const response = await fetch(record.consentUrl, {
        body: JSON.stringify({
          disclosureVersion: record.disclosure.version,
          language: record.locale,
        }),
        headers: { "content-type": "application/json" },
        method: "POST",
      });
      const payload = (await response.json().catch(() => null)) as {
        consentedAt?: number;
        error?: string;
      } | null;

      if (!response.ok || typeof payload?.consentedAt !== "number") {
        setConsentError(payload?.error ?? t(locale, "consentDialog.saveError"));
        return false;
      }

      setConsentedAt(payload.consentedAt);
      return true;
    } catch {
      setConsentError(t(locale, "consentDialog.saveError"));
      return false;
    } finally {
      setIsSavingConsent(false);
    }
  }

  async function handleDeclineSigning() {
    if (isDeclining) {
      return;
    }

    setIsDeclining(true);
    setDeclineError(null);

    try {
      const response = await fetch(record.declineUrl, {
        body: JSON.stringify({
          reason: declineReason,
        }),
        headers: {
          "content-type": "application/json",
        },
        method: "POST",
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        state?: string;
      } | null;

      if (!response.ok) {
        if (payload?.state) {
          leavingOnPurposeRef.current = true;
          window.location.reload();
          return;
        }

        setDeclineError(
          payload?.error ?? t(locale, "live.defaultDeclineError"),
        );
        setIsDeclining(false);
        return;
      }

      if (embedOrigin) {
        postToEmbedParent(embedOrigin, {
          envelopeId: record.envelopeId,
          signerId: record.signer.id,
          type: "signudoc:declined",
        });
      }

      // Not a reload: a decline retires this link, so reloading would land
      // on "This link has expired" instead of saying the decline was
      // recorded (issue #55).
      setHasDeclined(true);
    } catch {
      setDeclineError(t(locale, "live.defaultDeclineError"));
      setIsDeclining(false);
    }
  }

  function beginDocumentPan(event: ReactPointerEvent<HTMLDivElement>) {
    documentPanGestureRef.current = beginDocumentPanGesture({
      event,
      scrollContainer: paperGridRef.current,
      shouldIgnoreTarget: (target) =>
        Boolean(target.closest("[data-signing-field='true'], [role='dialog']")),
      zoomLevel,
    });
  }

  function handleDocumentPanMove(event: ReactPointerEvent<HTMLDivElement>) {
    moveDocumentPanGesture({
      event,
      gesture: documentPanGestureRef.current,
      onPanStart: () => setIsDocumentPanning(true),
      scrollContainer: paperGridRef.current,
    });
  }

  function endDocumentPan(event: ReactPointerEvent<HTMLDivElement>) {
    if (
      endDocumentPanGesture({
        event,
        gesture: documentPanGestureRef.current,
        onPanEnd: () => setIsDocumentPanning(false),
        scrollContainer: paperGridRef.current,
      })
    ) {
      documentPanGestureRef.current = null;
    }
  }

  if (hasDeclined) {
    return (
      <SigningStateScreen
        locale={locale}
        description={t(
          locale,
          isApprover
            ? "approval.rejected.description"
            : "live.declineConfirm.description",
        )}
        focusHeading
        title={t(
          locale,
          isApprover ? "approval.rejected.title" : "live.declineConfirm.title",
        )}
      />
    );
  }

  const disclosureConsent = needsConsent ? (
    <>
      <div
        aria-label={t(locale, "consentDialog.disclosureRegion")}
        lang={record.disclosure.language ?? locale}
        className="well max-h-[45vh] space-y-4 overflow-y-auto px-4 py-4 text-sm leading-6 text-(--secondary) sm:px-5"
        role="region"
        tabIndex={0}
      >
        {record.disclosure.sections.map((section, index) => (
          <section key={`${index}-${section.heading}`}>
            {section.heading ? (
              <h3 className="font-bold text-(--fg)">{section.heading}</h3>
            ) : null}
            <p
              className={
                section.heading
                  ? "mt-1 whitespace-pre-line"
                  : "whitespace-pre-line"
              }
            >
              {section.text}
            </p>
          </section>
        ))}
      </div>
      <label className="flex items-start gap-3 text-sm leading-6 text-(--fg)">
        <Checkbox
          aria-label={t(locale, "consentDialog.checkboxAria")}
          checked={isConsentChecked}
          className="mt-1"
          disabled={isSavingConsent}
          onCheckedChange={(checked) => setIsConsentChecked(checked === true)}
        />
        <span>{record.disclosure.statement}</span>
      </label>
      {consentError ? (
        <div className="notice notice-danger" role="alert">
          {consentError}
        </div>
      ) : null}
    </>
  ) : null;

  return (
    <div lang={locale} className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 bg-[rgba(243,244,248,0.88)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-[1320px] items-center justify-between gap-4 px-4 py-3 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-5">
            <Brand href="/" />
            <div className="hidden min-w-0 border-l border-(--border-strong) pl-5 sm:block">
              <p className="truncate text-sm font-bold text-(--fg)">
                {record.envelopeTitle}
              </p>
              <p className="mt-0.5 truncate text-[0.8125rem] text-(--tertiary)">
                {t(locale, "live.fromSender", { sender: record.senderName })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <a
              className="btn-quiet min-h-11 px-3 sm:px-4"
              download="document.pdf"
              href={`${record.documentUrl}?download=1`}
            >
              <DownloadIcon aria-hidden="true" className="size-4" />
              <span className="sr-only sm:not-sr-only">
                {t(locale, "live.downloadPdf")}
              </span>
            </a>
            <ShellButton
              className="min-h-11 px-4"
              disabled={isSubmitting || isDeclining}
              onClick={() => {
                setDeclineError(null);
                setIsDeclineDialogOpen(true);
              }}
              variant="secondary"
            >
              {t(locale, isApprover ? "approval.reject" : "live.decline")}
            </ShellButton>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1320px] flex-1 flex-col gap-5 px-4 pb-8 pt-1 sm:px-6">
        {isApprover ? (
          <div className="notice notice-accent" role="status">
            {t(locale, "approval.intro", {
              sender: record.senderName,
              title: record.envelopeTitle,
            })}
          </div>
        ) : null}
        {signatureProblem && providerSignature ? (
          <div className="notice notice-danger" role="alert">
            {describeProviderProblem(
              signatureProblem,
              providerSignature.providerName,
              locale,
            )}
          </div>
        ) : null}
        <section className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="panel rounded-[1.25rem] px-4 py-3">
              <div className="flex flex-col gap-3 xl:grid xl:grid-cols-[1fr_auto_1fr] xl:items-center">
                <div className="flex justify-center xl:justify-start">
                  <DocumentZoomControls
                    onDecrease={() =>
                      applyZoomLevel(
                        clampDocumentZoomLevel(zoomLevel - DOCUMENT_ZOOM_STEP),
                      )
                    }
                    onIncrease={() =>
                      applyZoomLevel(
                        clampDocumentZoomLevel(zoomLevel + DOCUMENT_ZOOM_STEP),
                      )
                    }
                    onReset={() => applyZoomLevel(DEFAULT_DOCUMENT_ZOOM_LEVEL)}
                    zoomLevel={zoomLevel}
                  />
                </div>

                <div className="flex items-center justify-center gap-3">
                  <button
                    aria-label={t(locale, "live.previousPage")}
                    className="btn-quiet size-10 px-0"
                    disabled={activePage === 1}
                    onClick={() =>
                      setActivePage((page) => Math.max(1, page - 1))
                    }
                    type="button"
                  >
                    <ChevronLeftIcon className="size-4" />
                  </button>
                  <div className="min-w-[7.5rem] text-center">
                    <p className="sr-only">{t(locale, "live.documentPage")}</p>
                    <p className="text-sm font-bold text-(--fg)">
                      {t(locale, "live.pageOf", {
                        count: record.pageCount,
                        page: activePage,
                      })}
                    </p>
                  </div>
                  <button
                    aria-label={t(locale, "live.nextPage")}
                    className="btn-quiet size-10 px-0"
                    disabled={activePage === record.pageCount}
                    onClick={() =>
                      setActivePage((page) =>
                        Math.min(record.pageCount, page + 1),
                      )
                    }
                    type="button"
                  >
                    <ChevronRightIcon className="size-4" />
                  </button>
                </div>

                <div className="flex justify-center xl:justify-end">
                  <SigningToolbarStatus
                    hasLockedFields={pageVisibleFields.length > 0}
                    pageHasNoFields={
                      isDocumentReady &&
                      pageCurrentFields.length === 0 &&
                      pageVisibleFields.length === 0
                    }
                    locale={locale}
                    remainingFields={remainingFields}
                  />
                </div>
              </div>
            </div>

            <div className="panel overflow-hidden rounded-[1.25rem]">
              <div
                className={`relative overflow-auto p-3 sm:p-6 ${
                  zoomLevel > DEFAULT_DOCUMENT_ZOOM_LEVEL
                    ? isDocumentPanning
                      ? "cursor-grabbing"
                      : "cursor-grab"
                    : ""
                }`}
                data-paper-grid
                onPointerCancel={endDocumentPan}
                onPointerDown={beginDocumentPan}
                onPointerMove={handleDocumentPanMove}
                onPointerUp={endDocumentPan}
                ref={paperGridRef}
              >
                <div
                  className={`mx-auto ${
                    zoomLevel > DEFAULT_DOCUMENT_ZOOM_LEVEL
                      ? "w-full"
                      : "flex justify-center"
                  }`}
                >
                  <div
                    className="relative overflow-hidden rounded-md bg-white shadow-[0_1px_2px_rgba(28,29,43,0.08),0_12px_32px_rgba(28,29,43,0.12)]"
                    style={{
                      width: `${zoomLevel * 100}%`,
                    }}
                  >
                    <div
                      className="relative overflow-hidden"
                      data-field-viewport
                      style={{
                        aspectRatio: `${activePageRecord?.widthPt ?? 8.5} / ${activePageRecord?.heightPt ?? 11}`,
                      }}
                    >
                      <PdfPageCanvas
                        documentUrl={record.documentUrl}
                        onRenderStateChange={setPdfRenderState}
                        pageNumber={activePage}
                      />

                      {isDocumentReady
                        ? pageVisibleFields.map((field) => (
                            <VisibleFieldStamp
                              field={field}
                              key={field.id}
                              locale={locale}
                            />
                          ))
                        : null}

                      {isDocumentReady
                        ? pageCurrentFields.map((field) => (
                            <CurrentSignerField
                              checkboxValue={Boolean(checkboxValues[field.id])}
                              field={field}
                              key={field.id}
                              localDateLabels={localDateLabels}
                              isInvalid={isInvalidEntry(field)}
                              tooLongMessage={
                                tooLongAnswers[field.id] !== undefined
                                  ? describeTooLongAnswer(
                                      tooLongAnswers[field.id]!,
                                      locale,
                                    )
                                  : null
                              }
                              locale={locale}
                              signerName={record.signer.name}
                              onCheckboxChange={(checked) => {
                                setSubmitError(null);
                                setCheckboxValues((current) => {
                                  const next = {
                                    ...current,
                                    [field.id]: checked,
                                  };

                                  // Choosing one radio button lets go of
                                  // the others in its group.
                                  if (field.type === "radio" && checked) {
                                    for (const button of getRadioGroup(
                                      field,
                                      record.currentSignerFields,
                                    )) {
                                      if (button.id !== field.id) {
                                        next[button.id] = false;
                                      }
                                    }
                                  }

                                  return next;
                                });
                              }}
                              onSignatureClick={() =>
                                handleSignatureFieldClick(field)
                              }
                              onTextChange={(value) => {
                                setSubmitError(null);
                                setTextValues((current) => ({
                                  ...current,
                                  [field.id]: value,
                                }));
                              }}
                              signatureEntry={signatureValues[field.id]}
                              textValue={textValues[field.id] ?? ""}
                            />
                          ))
                        : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <aside className="min-w-0 space-y-4 xl:sticky xl:top-[5.25rem] xl:self-start">
            <section className="panel rounded-[1.25rem] p-5">
              <p className="section-eyebrow">
                {t(locale, isApprover ? "approval.role" : "live.currentSigner")}
              </p>
              <div className="mt-3 flex items-center gap-3">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-(--accent-soft) text-[0.9375rem] font-bold text-(--accent-ink)">
                  {getSignerInitials(record.signer.name)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[0.9375rem] font-bold text-(--fg)">
                    {record.signer.name}
                  </p>
                  <p className="truncate text-sm text-(--secondary)">
                    {record.signer.email}
                  </p>
                </div>
              </div>

              <div className="well mt-5 p-4" hidden={isApprover}>
                <p className="section-eyebrow">
                  {t(locale, "live.readyToFinish")}
                </p>
                <p className="mt-1.5 text-[0.9375rem] font-bold text-(--fg)">
                  {remainingFields === 0
                    ? t(locale, "live.allComplete")
                    : t(locale, "live.remaining", { count: remainingFields })}
                </p>
                {invalidNumberCount > 0 ? (
                  <p
                    className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-(--danger)"
                    role="alert"
                  >
                    {t(locale, "live.numberWarning", {
                      message: t(locale, "error.numberEntry"),
                    })}
                  </p>
                ) : null}
                {overfilledCheckboxGroup ? (
                  <p
                    className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-(--danger)"
                    role="alert"
                  >
                    {t(locale, "live.tooManyBoxes", {
                      rule: describeCheckboxGroupProblem(
                        overfilledCheckboxGroup,
                        locale,
                      ),
                    })}
                  </p>
                ) : null}
                {tooLongFields.map((field) => (
                  <p
                    className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-(--danger)"
                    key={field.id}
                    role="alert"
                  >
                    {t(
                      locale,
                      field.type === "number"
                        ? "live.numberBoxFull"
                        : "live.textBoxFull",
                      { max: tooLongAnswers[field.id]!, page: field.page },
                    )}
                  </p>
                ))}
                <div
                  aria-hidden="true"
                  className="mt-3 h-2 overflow-hidden rounded-full bg-(--surface-strong)"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${
                      remainingFields === 0 ? "bg-(--success)" : "bg-(--accent)"
                    }`}
                    style={{ width: `${completionPercent}%` }}
                  />
                </div>
                <p className="mt-3 text-[0.8125rem] leading-5 text-(--secondary)">
                  {t(locale, "live.lockedFieldsNote")}
                </p>
              </div>

              <div className="mt-4">
                <ShellButton
                  className="w-full"
                  disabled={!canFinish || isDeclining || isSubmitting}
                  onClick={() => {
                    setSubmitError(null);
                    setIsFinishDialogOpen(true);
                  }}
                >
                  {t(locale, isApprover ? "approval.approve" : "live.finish")}
                </ShellButton>
              </div>
            </section>

            <section
              className="panel rounded-[1.25rem] p-5"
              hidden={isApprover}
            >
              <div className="flex items-center justify-between gap-3">
                <p className="section-eyebrow">
                  {t(locale, "live.assignedFields")}
                </p>
                <span className="pill pill-neutral">
                  {actionSummaryFields.length}
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {actionSummaryFields.map((field) => (
                  <FieldStatusRow
                    isComplete={isFieldComplete(
                      field,
                      record.currentSignerFields,
                      enteredValues,
                    )}
                    isInvalid={isInvalidEntry(field)}
                    key={field.id}
                    label={t(locale, "live.fieldOnPage", {
                      label: getSummaryLabel(field, locale),
                      page: field.page,
                    })}
                    locale={locale}
                    value={getCompletionValue(
                      field,
                      record.currentSignerFields,
                      {
                        ...enteredValues,
                        localDateLabels,
                        locale,
                        signerName: record.signer.name,
                      },
                    )}
                  />
                ))}
              </div>
            </section>
          </aside>
        </section>
      </main>

      <PublicLegalFooter locale={locale} />

      {signatureModal ? (
        <SignatureModal
          existingEntry={
            signatureValues[signatureModal.fieldId] ??
            reusableSignatureEntries[signatureModal.type] ??
            undefined
          }
          drawnSignatureVersion={drawnSignatureVersion}
          fieldType={signatureModal.type}
          locale={locale}
          onApply={(entry) => {
            setReusableSignatureEntries((current) => ({
              ...current,
              [signatureModal.type]: entry,
            }));
            setSignatureValues((current) => ({
              // One signature is kept per document: the one last chosen to
              // save, so ticking Save here clears it on the other fields.
              ...(entry.remember
                ? Object.fromEntries(
                    Object.entries(current).map(([id, value]) => [
                      id,
                      value.remember ? { ...value, remember: false } : value,
                    ]),
                  )
                : current),
              [signatureModal.fieldId]: entry,
            }));
            setSubmitError(null);
            setSignatureModal(null);
          }}
          onClearDrawnSignature={() =>
            setDrawnSignatureVersion((current) => current + 1)
          }
          onClose={() => setSignatureModal(null)}
          onModeChange={(mode) =>
            setSignatureModal((current) =>
              current
                ? {
                    ...current,
                    mode,
                  }
                : null,
            )
          }
          savedSignature={savedSignature}
          signatureMode={signatureModal.mode}
          canRememberSignature={canRememberSignature}
          signerName={record.signer.name}
        />
      ) : null}

      {isFinishDialogOpen ? (
        <DialogFrame
          locale={locale}
          description={t(
            locale,
            isApprover
              ? "approval.finish.description"
              : "finishDialog.description",
            { title: record.envelopeTitle, sender: record.senderName },
          )}
          title={t(
            locale,
            isApprover ? "approval.finish.title" : "finishDialog.title",
          )}
          onClose={() => {
            if (isSubmitting) {
              return;
            }

            setIsFinishDialogOpen(false);
            setSubmitError(null);
          }}
        >
          {isApprover ? (
            <p className="text-sm leading-6 text-(--secondary)">
              {t(locale, "approval.finish.confirm")}
            </p>
          ) : providerSignature ? (
            <div className="grid gap-3 text-sm leading-6 text-(--secondary)">
              <p>
                {t(
                  locale,
                  providerSignature.level === "qualified"
                    ? "finishDialog.qualified"
                    : "finishDialog.advanced",
                )}
              </p>
              <p>
                {t(locale, "finishDialog.providerSteps", {
                  provider: providerSignature.providerName,
                })}
              </p>
            </div>
          ) : (
            <p className="text-sm leading-6 text-(--secondary)">
              {t(locale, "finishDialog.plainConfirm")}
            </p>
          )}
          {needsConsentAtFinish ? disclosureConsent : null}
          {part11 ? (
            <div className="grid gap-4">
              <div className="well rounded-xl px-3.5 py-3">
                <p className="text-xs font-semibold text-(--tertiary)">
                  {t(locale, "finishDialog.meaningOfSignature")}
                </p>
                <p className="mt-0.5 text-sm font-semibold text-(--fg)">
                  {part11.meaningLabel}: {part11.meaningStatement}
                </p>
              </div>
              <label className="flex items-start gap-3 text-sm leading-6 text-(--secondary)">
                <Checkbox
                  aria-label={t(locale, "finishDialog.confirmMeaningAria")}
                  checked={isMeaningConfirmed}
                  className="mt-1"
                  disabled={isSubmitting}
                  onCheckedChange={(checked) =>
                    setIsMeaningConfirmed(checked === true)
                  }
                />
                <span>{t(locale, "finishDialog.confirmMeaning")}</span>
              </label>
              <p className="text-sm leading-6 text-(--secondary)">
                {t(locale, "finishDialog.enterCredentials")}
              </p>
              <FieldShell
                autoComplete="username"
                disabled={isSubmitting}
                label={t(locale, "finishDialog.emailAddress")}
                name="reauth-email"
                onChange={(event) => setReauthEmail(event.target.value)}
                readOnly={false}
                type="email"
                value={reauthEmail}
              />
              <FieldShell
                autoComplete="current-password"
                disabled={isSubmitting}
                label={t(locale, "finishDialog.password")}
                name="reauth-password"
                onChange={(event) => setReauthPassword(event.target.value)}
                readOnly={false}
                type="password"
                value={reauthPassword}
              />
            </div>
          ) : null}
          {submitError ? (
            <div className="notice notice-danger" role="alert">
              {submitError}
            </div>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <ShellButton
              disabled={isDeclining || isSubmitting}
              onClick={() => {
                setIsFinishDialogOpen(false);
                setSubmitError(null);
              }}
              variant="secondary"
            >
              {t(locale, "finishDialog.back")}
            </ShellButton>
            <ShellButton
              disabled={
                !isReauthReady || (needsConsentAtFinish && !isConsentChecked)
              }
              loading={isSubmitting}
              onClick={handleFinishSigning}
            >
              {isApprover
                ? isSubmitting
                  ? t(locale, "approval.approving")
                  : t(locale, "approval.approve")
                : providerSignature
                  ? isSubmitting
                    ? t(locale, "finishDialog.preparing")
                    : t(locale, "finishDialog.continueToProvider", {
                        provider: providerSignature.providerName,
                      })
                  : isSubmitting
                    ? t(locale, "finishDialog.finishing")
                    : t(locale, "finishDialog.finishSigning")}
            </ShellButton>
          </div>
        </DialogFrame>
      ) : null}

      {needsConsent && !consentAtFinish && !isDeclineDialogOpen ? (
        <DialogFrame
          locale={locale}
          description={t(
            locale,
            isApprover
              ? "approval.consent.description"
              : "consentDialog.description",
            { sender: record.senderName, title: record.envelopeTitle },
          )}
          onClose={() => undefined}
          title={t(
            locale,
            isApprover ? "approval.consent.title" : "consentDialog.title",
          )}
        >
          {disclosureConsent}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <ShellButton
              disabled={isSavingConsent}
              onClick={() => {
                setDeclineError(null);
                setIsDeclineDialogOpen(true);
              }}
              variant="secondary"
            >
              {t(locale, isApprover ? "approval.reject" : "live.decline")}
            </ShellButton>
            <ShellButton
              disabled={!isConsentChecked}
              loading={isSavingConsent}
              onClick={handleConsent}
            >
              {t(locale, "consentDialog.agree")}
            </ShellButton>
          </div>
        </DialogFrame>
      ) : null}

      {isDeclineDialogOpen ? (
        <DialogFrame
          locale={locale}
          description={t(
            locale,
            isApprover
              ? "approval.reject.description"
              : "declineDialog.description",
            { sender: record.senderName },
          )}
          title={t(
            locale,
            isApprover ? "approval.reject.title" : "declineDialog.title",
          )}
          onClose={() => {
            if (isDeclining) {
              return;
            }

            setDeclineError(null);
            setIsDeclineDialogOpen(false);
          }}
        >
          <label className="grid gap-1.5">
            <span className="text-[0.8125rem] font-semibold text-(--secondary)">
              {t(locale, "declineDialog.reason")}
            </span>
            <Textarea
              autoFocus
              className="min-h-28"
              id="signing-decline-reason"
              maxLength={MAX_DECLINE_REASON_LENGTH}
              name="signing-decline-reason"
              onChange={(event) => setDeclineReason(event.target.value)}
              placeholder={t(locale, "declineDialog.reasonPlaceholder")}
              value={declineReason}
            />
          </label>
          {declineError ? (
            <div className="notice notice-danger" role="alert">
              {declineError}
            </div>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <ShellButton
              disabled={isDeclining}
              onClick={() => {
                setDeclineError(null);
                setIsDeclineDialogOpen(false);
              }}
              variant="secondary"
            >
              {t(locale, "declineDialog.cancel")}
            </ShellButton>
            <ShellButton
              loading={isDeclining}
              onClick={handleDeclineSigning}
              variant="danger"
            >
              {isApprover
                ? isDeclining
                  ? t(locale, "approval.rejecting")
                  : t(locale, "approval.reject")
                : isDeclining
                  ? t(locale, "declineDialog.declining")
                  : t(locale, "declineDialog.declineToSign")}
            </ShellButton>
          </div>
        </DialogFrame>
      ) : null}
    </div>
  );
}

function SigningToolbarStatus({
  hasLockedFields,
  pageHasNoFields,
  locale,
  remainingFields,
}: {
  hasLockedFields: boolean;
  pageHasNoFields: boolean;
  locale: SignerLocale;
  remainingFields: number;
}) {
  return (
    <div className="inline-flex min-h-10 items-center gap-2.5 rounded-full bg-(--surface) py-1.5 pl-2.5 pr-4">
      <span
        aria-hidden="true"
        className={`inline-flex size-6 items-center justify-center rounded-full ${
          remainingFields === 0
            ? "bg-(--success-soft) text-(--success)"
            : "bg-(--accent) text-white"
        }`}
      >
        {remainingFields === 0 ? (
          <svg
            aria-hidden="true"
            className="size-3.5"
            fill="none"
            viewBox="0 0 16 16"
          >
            <path
              d="M3.5 8.5 6.5 11.5 12.5 4.5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        ) : (
          <span className="text-[11px] font-bold leading-none">
            {remainingFields}
          </span>
        )}
      </span>
      <div className="min-w-0">
        <p className="text-[0.8125rem] font-bold leading-tight text-(--fg)">
          {remainingFields === 0
            ? t(locale, "live.readyToFinish")
            : t(locale, "live.toolbar.manyRemaining", {
                count: remainingFields,
              })}
        </p>
        <p className="text-xs leading-tight text-(--tertiary)">
          {pageHasNoFields
            ? t(locale, "live.noFieldsOnPage")
            : hasLockedFields
              ? t(locale, "live.lockedValues")
              : t(locale, "live.currentSignerView")}
        </p>
      </div>
    </div>
  );
}

function SignerFieldEditor({
  error,
  field,
  locale,
  onChange,
  value,
}: {
  error: string | null;
  field: SigningCurrentField;
  locale: SignerLocale;
  onChange: (value: string) => void;
  value: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [previewMaxPixels, setPreviewMaxPixels] = useState(14);
  const [needsSheet, setNeedsSheet] = useState(false);
  const [open, setOpen] = useState(false);
  const [focused, setFocused] = useState(false);

  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;

    const mobile = window.matchMedia("(pointer: coarse), (max-width: 767px)");
    const update = () => {
      const { height, width } = element.getBoundingClientRect();
      // Allow 24 by 80 pixels inside the mobile field's 1px border.
      setPreviewMaxPixels(mobile.matches ? 16 : 14);
      setNeedsSheet(mobile.matches && (height < 26 || width < 82));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    mobile.addEventListener("change", update);
    return () => {
      observer.disconnect();
      mobile.removeEventListener("change", update);
    };
  }, []);

  const label = getFieldLabel(field, locale);
  const id = `signing-field-${field.id}`;
  const dropdown = field.type === "dropdown";
  const placeholder = dropdown
    ? field.required
      ? t(locale, "live.chooseOne")
      : t(locale, "live.noAnswer")
    : field.type === "number"
      ? t(locale, "field.canvas.number")
      : label;
  const preview = (
    <FittedFieldText
      aria-hidden
      className={`pointer-events-none absolute inset-0 flex items-center whitespace-nowrap px-1 leading-none ${dropdown ? "pr-5" : ""} ${value ? "text-(--fg)" : "text-(--secondary)"}`}
      maxPixels={previewMaxPixels}
      text={value || (shouldShowInlineFieldLabel(field) ? placeholder : "")}
    />
  );
  const control = {
    "aria-describedby": error ? `${id}-error` : undefined,
    "aria-invalid": error ? true : undefined,
    "aria-label": label,
    className: open
      ? "field-input min-h-[48px] text-[16px] leading-5"
      : `block h-full w-full appearance-none border-none bg-transparent py-0 text-sm outline-none pointer-coarse:text-[16px] max-[768px]:text-[16px] ${dropdown ? "cursor-pointer bg-size-[0.75rem] bg-position-[right_0.25rem_center] pr-5 pl-1.5" : "px-2 placeholder:text-(--placeholder) pointer-coarse:px-1 max-[768px]:px-1"} ${!focused ? "text-transparent" : dropdown && !value ? "text-(--secondary)" : "text-(--fg)"}`,
    id,
    name: id,
    onBlur: () => setFocused(false),
    onFocus: () => setFocused(!open),
    value,
  };
  const editor = dropdown ? (
    <select {...control} onChange={(event) => onChange(event.target.value)}>
      <option value="">{placeholder}</option>
      {(field.options ?? []).map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  ) : (
    <input
      {...control}
      autoComplete={field.type === "number" ? "off" : undefined}
      inputMode={field.type === "number" ? "decimal" : undefined}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (open && event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          setOpen(false);
        }
      }}
      placeholder={
        open || (focused && shouldShowInlineFieldLabel(field))
          ? placeholder
          : ""
      }
    />
  );

  return (
    <div
      className={`field-box absolute z-2 overflow-hidden rounded-[0.375rem] border-2 focus-within:bg-white pointer-coarse:border max-[768px]:border ${
        error
          ? "border-(--danger) bg-(--danger-soft)"
          : "border-(--accent) bg-[rgb(var(--accent-rgb)/0.07)]"
      }`}
      data-signing-field="true"
      ref={box}
      style={getFieldFrame(field)}
      title={error ?? undefined}
    >
      {/* Keep the current editor mounted until inline blur or dialog close. */}
      {open || (needsSheet && !focused) ? (
        <button
          aria-describedby={error ? `${id}-error` : undefined}
          aria-haspopup="dialog"
          aria-label={value ? `${label}: ${value}` : label}
          className="block h-full w-full text-left"
          onClick={(event) => {
            // Safari does not focus tapped buttons. Capture it for DialogFrame,
            // then focus the mounted control while the tap is still active.
            event.currentTarget.focus();
            flushSync(() => setOpen(true));
            document.getElementById(id)?.focus();
          }}
          type="button"
        >
          {preview}
          {dropdown && (
            <ChevronDownIcon
              aria-hidden
              className="absolute top-1/2 right-1 size-3 max-h-full -translate-y-1/2"
            />
          )}
        </button>
      ) : (
        <>
          {editor}
          {!focused && preview}
        </>
      )}
      {/* Mounted in both modes, so the phone button announces the error too. */}
      {error && (
        <span className="sr-only" id={`${id}-error`}>
          {error}
        </span>
      )}
      {open && (
        <DialogFrame
          locale={locale}
          description={
            error ??
            t(locale, field.required ? "pills.required" : "live.optional")
          }
          fallbackFocusId={id}
          onClose={() => setOpen(false)}
          title={label}
        >
          {editor}
          <ShellButton onClick={() => setOpen(false)}>
            {t(locale, "live.done")}
          </ShellButton>
        </DialogFrame>
      )}
    </div>
  );
}

function CurrentSignerField({
  checkboxValue,
  field,
  isInvalid,
  localDateLabels,
  locale,
  onCheckboxChange,
  onSignatureClick,
  onTextChange,
  signatureEntry,
  signerName,
  textValue,
  tooLongMessage = null,
}: {
  checkboxValue: boolean;
  field: SigningCurrentField;
  /** True for a number field holding something that is not a number. */
  isInvalid: boolean;
  localDateLabels: Record<DateFormat, string>;
  locale: SignerLocale;
  onCheckboxChange: (checked: boolean) => void;
  onSignatureClick: () => void;
  onTextChange: (value: string) => void;
  signatureEntry?: SignatureEntry;
  /** What a name field shows: the name the sender gave this signer. */
  signerName: string;
  textValue: string;
  /** Set when a text answer is too long for its box on the document. */
  tooLongMessage?: string | null;
}) {
  const frame = getFieldFrame(field);

  if (field.type === "signature" || field.type === "initials") {
    return (
      <button
        aria-label={getSummaryLabel(field, locale)}
        className={`field-box absolute z-2 overflow-hidden rounded-[0.375rem] border-2 border-(--accent) text-(--accent-ink) transition ${
          signatureEntry?.value
            ? "bg-[rgb(var(--accent-rgb)/0.10)]"
            : "bg-[rgb(var(--accent-rgb)/0.07)] hover:bg-[rgb(var(--accent-rgb)/0.16)]"
        }`}
        data-signing-field="true"
        onClick={onSignatureClick}
        style={frame}
        type="button"
      >
        <span className="pointer-events-none flex h-full w-full items-center justify-center overflow-hidden px-1 text-center">
          {signatureEntry?.inputMethod === "drawn" &&
          signatureEntry.imageDataUrl ? (
            <span className="relative block h-full w-full">
              <Image
                alt={t(
                  locale,
                  field.type === "initials"
                    ? "modal.initialsPreviewAlt"
                    : "modal.signaturePreviewAlt",
                )}
                className="object-contain p-1"
                fill
                src={signatureEntry.imageDataUrl}
                unoptimized
              />
            </span>
          ) : signatureEntry?.value ? (
            <FittedFieldText
              className="block max-w-full truncate px-1"
              maxPixels={signatureEntry.inputMethod === "typed" ? 17 : 14}
              style={{
                fontFamily:
                  signatureEntry.inputMethod === "typed"
                    ? typedSignatureFont
                    : undefined,
              }}
              text={signatureEntry.value}
            />
          ) : (
            <FittedFieldText
              className="block max-w-full truncate px-1 font-bold"
              maxPixels={12}
              text={getCanvasFieldLabel(field, locale)}
            />
          )}
        </span>
      </button>
    );
  }

  // Filled in for the signer: the day they sign, or their name.
  if (field.type === "date" || field.type === "name") {
    const value =
      field.type === "date"
        ? localDateLabels[field.dateFormat ?? "date"]
        : signerName;

    // One line, made smaller if need be, as the signed PDF stamps it.
    return (
      <div
        className="field-box absolute z-2 overflow-hidden rounded-[0.375rem] border border-(--border-strong) bg-white/92 text-(--fg)"
        data-signing-field="true"
        style={frame}
      >
        <FittedFieldText
          as="p"
          className="flex h-full items-center justify-center px-1.5 font-semibold whitespace-nowrap"
          maxPixels={12}
          text={value}
        />
      </div>
    );
  }

  if (
    field.type === "text" ||
    field.type === "number" ||
    field.type === "dropdown"
  ) {
    return (
      <SignerFieldEditor
        field={field}
        locale={locale}
        error={
          tooLongMessage ?? (isInvalid ? t(locale, "error.numberEntry") : null)
        }
        onChange={onTextChange}
        value={textValue}
      />
    );
  }

  if (field.type === "radio") {
    return (
      <button
        aria-checked={checkboxValue}
        aria-label={getFieldLabel(field, locale)}
        className={`absolute z-2 flex items-center justify-center rounded-full border-2 border-(--accent) text-(--accent-ink) transition ${
          checkboxValue
            ? "bg-[rgb(var(--accent-rgb)/0.14)]"
            : "bg-white hover:bg-[rgb(var(--accent-rgb)/0.10)]"
        }`}
        data-signing-field="true"
        // An answer that is needed can be changed but not taken back; one
        // that is optional can be cleared by choosing it again.
        onClick={() => onCheckboxChange(field.required ? true : !checkboxValue)}
        role="radio"
        style={frame}
        type="button"
      >
        {checkboxValue ? (
          <span
            aria-hidden="true"
            className="block size-[52%] max-h-3 max-w-3 rounded-full bg-current"
          />
        ) : null}
      </button>
    );
  }

  const groupRule = isGroupedCheckbox(field)
    ? describeSelectionRule(
        field.selectionRule ?? "at_least",
        field.selectionCount,
        locale,
      )
    : null;

  return (
    <button
      aria-label={
        groupRule
          ? `${getFieldLabel(field, locale)}. ${groupRule}`
          : getFieldLabel(field, locale)
      }
      aria-pressed={checkboxValue}
      className={`absolute z-2 flex items-center justify-center rounded-[0.25rem] border-2 ${
        isInvalid ? "border-(--danger)" : "border-(--accent)"
      } text-(--accent-ink) transition ${
        checkboxValue
          ? "bg-[rgb(var(--accent-rgb)/0.14)]"
          : "bg-white hover:bg-[rgb(var(--accent-rgb)/0.10)]"
      }`}
      data-signing-field="true"
      onClick={() => onCheckboxChange(!checkboxValue)}
      style={frame}
      title={groupRule ?? undefined}
      type="button"
    >
      {checkboxValue ? (
        <svg
          aria-hidden="true"
          className="h-[68%] w-[68%] max-h-4 max-w-4 text-current"
          fill="none"
          viewBox="0 0 16 16"
        >
          <path
            d="M3.5 8.5 6.5 11.5 12.5 4.5"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
          />
        </svg>
      ) : null}
    </button>
  );
}

function VisibleFieldStamp({
  field,
  locale,
}: {
  field: SigningVisibleField;
  locale: SignerLocale;
}) {
  const frame = getFieldFrame(field);

  if (field.type === "radio") {
    return (
      <div
        className="pointer-events-none absolute z-1 flex items-center justify-center rounded-full border border-(--border-strong) bg-[rgba(28,29,43,0.03)]"
        data-signing-field="true"
        style={frame}
      >
        {field.checked ? (
          <span
            aria-hidden="true"
            className="block size-[52%] max-h-3 max-w-3 rounded-full bg-(--secondary)"
          />
        ) : null}
      </div>
    );
  }

  if (field.type === "checkbox") {
    return (
      <div
        className="pointer-events-none absolute z-1 flex items-center justify-center rounded-[0.25rem] border border-(--border-strong) bg-[rgba(28,29,43,0.03)]"
        data-signing-field="true"
        style={frame}
      >
        {field.checked ? (
          <svg
            aria-hidden="true"
            className="h-[68%] w-[68%] max-h-4 max-w-4 text-(--secondary)"
            fill="none"
            viewBox="0 0 16 16"
          >
            <path
              d="M3.5 8.5 6.5 11.5 12.5 4.5"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
            />
          </svg>
        ) : null}
      </div>
    );
  }

  if (
    (field.type === "signature" || field.type === "initials") &&
    field.imageDataUrl
  ) {
    return (
      <div
        className="pointer-events-none absolute z-1 overflow-hidden rounded-[0.375rem] border border-(--border-strong) bg-[rgba(28,29,43,0.03)]"
        data-signing-field="true"
        style={frame}
      >
        <Image
          alt={t(locale, "modal.completedAlt", {
            fieldType: t(
              locale,
              field.type === "initials"
                ? "field.noun.initials"
                : "field.noun.signature",
            ),
            signer: field.signerName,
          })}
          className="object-contain"
          fill
          src={field.imageDataUrl}
          unoptimized
        />
      </div>
    );
  }

  const visibleValue = getVisibleFieldValue(field, locale);
  const isTypedSignature =
    field.inputMethod === "typed" &&
    (field.type === "signature" || field.type === "initials");

  return (
    <div
      className="field-box pointer-events-none absolute z-1 overflow-hidden rounded-[0.375rem] border border-(--border-strong) bg-[rgba(28,29,43,0.03)] text-(--secondary)"
      data-signing-field="true"
      style={frame}
    >
      <div className="flex h-full w-full items-center overflow-hidden px-1">
        {/* Centred like the signed PDF stamps them. */}
        <FittedFieldText
          as="p"
          className={`truncate font-medium ${
            field.type === "date" || field.type === "name" || isTypedSignature
              ? "w-full text-center"
              : ""
          }`}
          maxPixels={isTypedSignature ? 16 : 12}
          style={{
            fontFamily: isTypedSignature ? typedSignatureFont : undefined,
          }}
          text={visibleValue}
        />
      </div>
    </div>
  );
}

const signatureModeTabsPrimitives: SignatureModeTabsPrimitives = {
  Content: TabsContent,
  List: TabsList,
  Root: Tabs,
  Trigger: TabsTrigger,
};

function SignatureModal({
  existingEntry,
  drawnSignatureVersion,
  fieldType,
  locale,
  onApply,
  onClearDrawnSignature,
  onClose,
  onModeChange,
  savedSignature,
  signatureMode,
  canRememberSignature,
  signerName,
}: {
  existingEntry?: SignatureEntry;
  drawnSignatureVersion: number;
  fieldType: "initials" | "signature";
  locale: SignerLocale;
  onApply: (entry: SignatureEntry) => void;
  onClearDrawnSignature: () => void;
  onClose: () => void;
  onModeChange: (mode: SignatureMode) => void;
  savedSignature: string | null;
  signatureMode: SignatureMode;
  canRememberSignature: boolean;
  signerName: string;
}) {
  const [drawnSignatureDataUrl, setDrawnSignatureDataUrl] = useState<
    string | null
  >(
    entryMode(existingEntry) === "drawn"
      ? (existingEntry?.imageDataUrl ?? null)
      : null,
  );
  const [uploadedSignatureDataUrl, setUploadedSignatureDataUrl] = useState<
    string | null
  >(
    entryMode(existingEntry) === "uploaded"
      ? (existingEntry?.imageDataUrl ?? null)
      : null,
  );
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [rememberSignature, setRememberSignature] = useState(
    existingEntry?.remember ?? false,
  );
  const [isConverting, setIsConverting] = useState(false);
  // Only the latest file chosen may become the uploaded image.
  const uploadRequestRef = useRef(0);
  const imageForMode =
    signatureMode === "drawn"
      ? drawnSignatureDataUrl
      : signatureMode === "uploaded"
        ? uploadedSignatureDataUrl
        : signatureMode === "saved"
          ? savedSignature
          : null;
  // Initials stay typed or drawn; one full signature is kept per address.
  const canRemember =
    canRememberSignature &&
    fieldType === "signature" &&
    (signatureMode === "drawn" || signatureMode === "uploaded");
  const [typedSignatureValue, setTypedSignatureValue] = useState(() => {
    if (existingEntry?.inputMethod === "typed" && existingEntry.value.trim()) {
      return existingEntry.value;
    }

    // The same whole-character cut as typing, so applying the default
    // submits what editing it would.
    return fieldType === "initials"
      ? truncateToWholeCharacters(getSignerInitials(signerName), 4)
      : signerName;
  });
  const drawPreviewMessage =
    drawnSignatureVersion === 0
      ? t(locale, "modal.drawPrompt")
      : drawnSignatureVersion === 1
        ? t(locale, "live.canvasClearedOne")
        : t(locale, "live.canvasClearedMany", {
            count: drawnSignatureVersion,
          });
  const typedPlaceholder = t(
    locale,
    fieldType === "initials"
      ? "modal.typeInitialsPlaceholder"
      : "modal.typeSignaturePlaceholder",
  );
  const normalizedTypedSignatureValue = typedSignatureValue.trim();
  const canApply =
    !isConverting &&
    (signatureMode === "typed"
      ? normalizedTypedSignatureValue.length > 0
      : Boolean(imageForMode));

  async function handleUpload(file: File | undefined) {
    if (!file) {
      return;
    }

    const request = ++uploadRequestRef.current;

    setUploadError(null);
    setUploadedSignatureDataUrl(null);
    setIsConverting(true);

    try {
      const dataUrl = await signatureImageFromFile(file);

      if (request === uploadRequestRef.current) {
        setUploadedSignatureDataUrl(dataUrl);
      }
    } catch (error) {
      if (request === uploadRequestRef.current) {
        setUploadError(
          // The image helper explains itself in English only.
          error instanceof SignatureImageError && locale === "en"
            ? error.message
            : t(locale, "modal.uploadReadError"),
        );
      }
    } finally {
      if (request === uploadRequestRef.current) {
        setIsConverting(false);
      }
    }
  }

  function handleApply() {
    if (signatureMode === "typed") {
      onApply({
        imageDataUrl: null,
        inputMethod: "typed",
        value: normalizedTypedSignatureValue,
      });
      return;
    }

    if (!imageForMode) {
      return;
    }

    onApply({
      imageDataUrl: imageForMode,
      imageSource: signatureMode,
      inputMethod: "drawn",
      remember: canRemember && rememberSignature,
      value: t(
        locale,
        fieldType === "initials"
          ? "modal.drawnInitials"
          : "modal.drawnSignature",
      ),
    });
  }

  function handleTypedSignatureValueChange(value: string) {
    if (fieldType === "initials") {
      setTypedSignatureValue(truncateToWholeCharacters(value.toUpperCase(), 4));
      return;
    }

    setTypedSignatureValue(value);
  }

  return (
    <DialogFrame
      locale={locale}
      description={t(locale, "modal.description")}
      title={t(
        locale,
        fieldType === "initials" ? "modal.addInitials" : "modal.addSignature",
      )}
      onClose={onClose}
    >
      <SignatureModeTabs
        labels={{
          drawn: t(locale, "modal.drawTab"),
          saved: t(locale, "modal.savedTab"),
          typed: t(locale, "modal.typeTab"),
          uploaded: t(locale, "modal.uploadTab"),
        }}
        drawnPanel={
          <>
            <SignatureDrawCanvas
              emptyMessage={drawPreviewMessage}
              // The canvas unmounts while the Type tab is shown, so it is seeded
              // from the drawing that Apply would use, never a stale one.
              initialDataUrl={drawnSignatureDataUrl}
              key={drawnSignatureVersion}
              locale={locale}
              onChange={setDrawnSignatureDataUrl}
            />
            <div className="mt-2 flex justify-end">
              <ShellButton
                className="min-h-10 px-4 text-sm"
                onClick={() => {
                  setDrawnSignatureDataUrl(null);
                  onClearDrawnSignature();
                }}
                variant="ghost"
              >
                {t(locale, "modal.clear")}
              </ShellButton>
            </div>
          </>
        }
        mode={signatureMode}
        onModeChange={(mode) => {
          setUploadError(null);
          onModeChange(mode);
        }}
        primitives={signatureModeTabsPrimitives}
        savedPanel={
          savedSignature && fieldType === "signature" ? (
            <>
              <div className="flex h-[220px] items-center justify-center rounded-xl border-2 border-dashed border-(--border-strong) bg-white p-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from this page */}
                <img
                  alt={t(locale, "modal.savedAlt")}
                  className="max-h-full max-w-full object-contain"
                  src={savedSignature}
                />
              </div>
              <p className="text-xs text-(--tertiary)">
                {t(locale, "modal.savedNote")}
              </p>
            </>
          ) : undefined
        }
        uploadedPanel={
          <>
            <div className="flex h-[220px] items-center justify-center rounded-xl border-2 border-dashed border-(--border-strong) bg-white p-4">
              {uploadedSignatureDataUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- a data URL made in this browser
                <img
                  alt={t(locale, "modal.uploadedAlt")}
                  className="max-h-full max-w-full object-contain"
                  src={uploadedSignatureDataUrl}
                />
              ) : (
                <p className="text-center text-sm text-(--tertiary)">
                  {t(locale, "modal.uploadHint")}
                </p>
              )}
            </div>
            <label className="block">
              <span className="sr-only">{t(locale, "modal.uploadChoose")}</span>
              <input
                accept="image/png,image/jpeg,image/webp"
                className="block w-full text-sm text-(--secondary) file:mr-3 file:rounded-lg file:border-0 file:bg-(--surface-strong) file:px-3 file:py-2 file:text-sm file:font-semibold"
                onChange={(event) => void handleUpload(event.target.files?.[0])}
                type="file"
              />
            </label>
          </>
        }
        typedPanel={
          <>
            <label className="grid gap-1.5">
              <span className="text-[0.8125rem] font-semibold text-(--secondary)">
                {fieldType === "initials"
                  ? t(locale, "modal.typeInitials")
                  : t(locale, "modal.typeSignature")}
              </span>
              <input
                autoFocus
                className="field-input"
                id={`signature-modal-${fieldType}`}
                maxLength={fieldType === "initials" ? 4 : 80}
                name={`signature-modal-${fieldType}`}
                onChange={(event) =>
                  handleTypedSignatureValueChange(event.target.value)
                }
                placeholder={typedPlaceholder}
                value={typedSignatureValue}
              />
            </label>

            <div className="well px-6 py-8 text-center">
              <p
                className={`text-[40px] leading-none sm:text-[52px] ${
                  normalizedTypedSignatureValue
                    ? "text-(--fg)"
                    : "text-(--placeholder)"
                }`}
                style={{ fontFamily: typedSignatureFont }}
              >
                {normalizedTypedSignatureValue || typedPlaceholder}
              </p>
              <p className="mt-4 text-xs font-medium text-(--tertiary)">
                {t(locale, "modal.rendered")}
              </p>
            </div>
          </>
        }
      />

      {canRemember ? (
        <label className="flex items-center gap-2 text-sm text-(--secondary)">
          <input
            checked={rememberSignature}
            onChange={(event) => setRememberSignature(event.target.checked)}
            type="checkbox"
          />
          {t(locale, "modal.rememberSignature")}
        </label>
      ) : null}

      {uploadError ? (
        <p className="notice notice-warning" role="alert">
          {uploadError}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <ShellButton onClick={onClose} variant="secondary">
          {t(locale, "modal.cancel")}
        </ShellButton>
        <ShellButton disabled={!canApply} onClick={handleApply}>
          {fieldType === "initials"
            ? t(locale, "modal.applyInitials")
            : t(locale, "modal.applySignature")}
        </ShellButton>
      </div>
    </DialogFrame>
  );
}

function SignatureDrawCanvas({
  emptyMessage,
  initialDataUrl,
  locale,
  onChange,
}: {
  emptyMessage: string;
  initialDataUrl?: string | null;
  locale: SignerLocale;
  onChange: (value: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const storedDataUrlRef = useRef<string | null>(initialDataUrl ?? null);
  const [hasSignature, setHasSignature] = useState(Boolean(initialDataUrl));

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const redrawStoredImage = () => {
      const context = canvas.getContext("2d");

      if (!context) {
        return;
      }

      context.clearRect(0, 0, canvas.width, canvas.height);

      if (!storedDataUrlRef.current) {
        return;
      }

      const image = new window.Image();

      image.onload = () => {
        context.drawImage(image, 0, 0, canvas.clientWidth, canvas.clientHeight);
      };
      image.src = storedDataUrlRef.current;
    };

    const resizeCanvas = () => {
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      const width = Math.max(canvas.offsetWidth, 1);
      const height = Math.max(canvas.offsetHeight, 1);

      canvas.width = Math.floor(width * ratio);
      canvas.height = Math.floor(height * ratio);
      const context = canvas.getContext("2d");

      if (!context) {
        return;
      }

      context.scale(ratio, ratio);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.lineWidth = 2.2;
      context.strokeStyle = "#111111";
      redrawStoredImage();
    };

    resizeCanvas();
    setHasSignature(Boolean(storedDataUrlRef.current));
    window.addEventListener("resize", resizeCanvas);

    return () => {
      window.removeEventListener("resize", resizeCanvas);
    };
  }, [onChange]);

  function getCanvasPoint(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;

    if (!canvas) {
      return null;
    }

    const rect = canvas.getBoundingClientRect();

    if (rect.width === 0 || rect.height === 0) {
      return null;
    }

    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;

    return { x, y };
  }

  function commitDrawing() {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const dataUrl = canvas.toDataURL("image/png");

    storedDataUrlRef.current = dataUrl;
    setHasSignature(true);
    onChange(dataUrl);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const point = getCanvasPoint(event);

    if (!canvas || !context || !point) {
      return;
    }

    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    isDrawingRef.current = true;
    lastPointRef.current = point;
    context.beginPath();
    context.arc(point.x, point.y, 1.2, 0, Math.PI * 2);
    context.fillStyle = "#111111";
    context.fill();
    context.beginPath();
    context.moveTo(point.x, point.y);
    setHasSignature(true);
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const point = getCanvasPoint(event);

    if (
      !isDrawingRef.current ||
      !canvas ||
      !context ||
      !point ||
      !lastPointRef.current
    ) {
      return;
    }

    event.preventDefault();
    context.beginPath();
    context.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    context.lineTo(point.x, point.y);
    context.stroke();
    lastPointRef.current = point;
    setHasSignature(true);
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;

    if (!isDrawingRef.current || !canvas) {
      return;
    }

    event.preventDefault();
    isDrawingRef.current = false;
    lastPointRef.current = null;
    canvas.releasePointerCapture(event.pointerId);
    commitDrawing();
  }

  return (
    <div className="relative overflow-hidden rounded-xl border-2 border-dashed border-(--border-strong) bg-white">
      <canvas
        aria-label={t(locale, "modal.canvasAria")}
        className="h-[220px] w-full touch-none"
        onPointerCancel={handlePointerEnd}
        onPointerDown={handlePointerDown}
        onPointerLeave={handlePointerEnd}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        ref={canvasRef}
      />
      {!hasSignature ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-(--tertiary)">
          {emptyMessage}
        </div>
      ) : null}
    </div>
  );
}

function DialogFrame({
  locale,
  children,
  description,
  fallbackFocusId,
  onClose,
  title,
}: {
  locale: SignerLocale;
  children: ReactNode;
  description: string;
  fallbackFocusId?: string;
  onClose: () => void;
  title: string;
}) {
  // These dialogs open from state, not from a Radix trigger, so on close
  // Radix has nowhere to send focus and it falls to the top of the page.
  // Remember what had focus when the dialog first rendered (before Radix
  // moves focus into it) and send focus back there, as a keyboard user
  // expects.
  const [returnFocusTarget] = useState(() =>
    typeof document === "undefined" ? null : document.activeElement,
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        lang={locale}
        className="max-h-[calc(100dvh-2rem)] max-w-[600px] overflow-y-auto p-0"
        onCloseAutoFocus={(event) => {
          if (
            returnFocusTarget instanceof HTMLElement &&
            returnFocusTarget !== document.body &&
            returnFocusTarget.isConnected
          ) {
            event.preventDefault();
            returnFocusTarget.focus();
          } else if (fallbackFocusId) {
            // A resize can replace the trigger with an inline editor.
            const editor = document.getElementById(fallbackFocusId);
            if (editor) {
              event.preventDefault();
              editor.focus();
            }
          }
        }}
        showCloseButton={false}
      >
        <div>
          <DialogHeader className="space-y-2 px-6 pt-6 sm:px-8 sm:pt-8">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 px-6 pb-6 pt-5 sm:px-8 sm:pb-8">
            {children}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function FieldStatusRow({
  isComplete,
  isInvalid,
  label,
  locale,
  value,
}: {
  isComplete: boolean;
  /** Filled in, but with something the field cannot take. */
  isInvalid: boolean;
  label: string;
  locale: SignerLocale;
  value: string;
}) {
  return (
    <div className="well flex items-center justify-between gap-3 rounded-xl px-3.5 py-3">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-(--tertiary)">{label}</p>
        <p className="mt-0.5 truncate text-sm font-semibold text-(--fg)">
          {value}
        </p>
      </div>
      <span
        className={`pill shrink-0 ${
          isInvalid
            ? "pill-danger"
            : isComplete
              ? "pill-success"
              : "pill-accent"
        }`}
      >
        {isInvalid
          ? t(locale, "pills.fixThis")
          : isComplete
            ? t(locale, "pills.complete")
            : t(locale, "pills.required")}
      </span>
    </div>
  );
}
