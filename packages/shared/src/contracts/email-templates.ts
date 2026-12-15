/** What a template's matches are logged as. */
export type EmailTemplateType = 'expense' | 'income';

/** Order of day, month and year in the date a template's `{date}` placeholder captures. */
export type EmailTemplateDateFormat = 'DMY' | 'MDY' | 'YMD';

/**
 * A user-written pattern for one kind of bank alert email, attached to a Gmail
 * listener. `body` is a real email with placeholders (`{amount}` is required;
 * `{date}`, `{merchant}`, `{card_last4}` and `{any}` are optional). A matching
 * email becomes a transaction on the device with no AI call. Mobile app only.
 */
export interface EmailTemplateDto {
  id: string;
  /** The listener (vault Gmail watcher) whose emails this template is tried on. */
  watcherId: string;
  name: string;
  body: string;
  /** How `{date}` is written in the email. Ignored when the body has no `{date}`. */
  dateFormat: EmailTemplateDateFormat;
  /** Whether a match logs an expense or an income (e.g. a refund or salary alert). */
  type: EmailTemplateType;
  /**
   * Tags the transaction gets. Empty (also after every tag was deleted) = reuse the tags of the
   * user's latest tagged transaction with the same title, else untagged.
   */
  tagIds: string[];
  /**
   * Optional day of month (1-31) the transaction is booked on, for credit card
   * billing: after this day it books on this day of the next month. `null` =
   * keep the email's date (the body `{date}`, else the date Gmail received it).
   */
  billingDay: number | null;
  /** A pasted example email, kept so the editor can re-run its live check. */
  sampleEmail: string | null;
}

/** Create/update payload for a template. The listener id rides in the call, not the body. */
export interface SaveEmailTemplateInput {
  name: string;
  body: string;
  dateFormat: EmailTemplateDateFormat;
  /** Defaults to `expense` when omitted. */
  type?: EmailTemplateType;
  tagIds?: string[];
  billingDay?: number | null;
  sampleEmail?: string;
}
