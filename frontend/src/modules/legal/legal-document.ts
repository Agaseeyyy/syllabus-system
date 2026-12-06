/**
 * Shared vocabulary for the public legal documents. The content files hold
 * plain, typed data only, so the documents stay reviewable as text and the
 * shell below remains the single renderer for both pages.
 */

export type LegalInlineLink = {
  /** Link text as it appears in the sentence. */
  text: string;
  /** Optional accessible name when the visible text alone is not descriptive. */
  ariaLabel?: string;
  href: string;
  /** Rendered with an external-link indicator. Internal routes stay plain. */
  external?: boolean;
};

/** A paragraph or list item: plain text, or text interleaved with links. */
export type LegalRichText = string | Array<string | LegalInlineLink>;

export type LegalBlock =
  | { type: "paragraph"; text: LegalRichText }
  | { type: "list"; items: LegalRichText[] };

export type LegalSection = {
  /** Stable id placed on the section heading; the section uses it as its aria-labelledby target. */
  id: string;
  heading: string;
  blocks: LegalBlock[];
};

export type LegalDocument = {
  /** Short label above the title, for example "Terms of Service". */
  kicker: string;
  title: string;
  intro: LegalRichText[];
  sections: LegalSection[];
  /** The companion document, linked from under the title and in the footer. */
  companion: { label: string; href: string; action: string };
};

export const LEGAL_EFFECTIVE_DATE = "6 December 2026";
export const LEGAL_LAST_UPDATED = "6 December 2026";

export const INSTITUTION = {
  shortName: "CSPC",
  fullName: "Camarines Sur Polytechnic Colleges",
  campus: "Nabua, Camarines Sur 4434, Philippines",
  systemName: "Syllabus Assistant Manager",
  systemShortName: "SAM",
} as const;

export const DATA_PROTECTION_OFFICER = {
  label: "Data Protection Officer",
  email: "dpo@cspc.edu.ph",
  phoneDisplay: "09190770432",
  phoneHref: "tel:+639190770432",
} as const;
