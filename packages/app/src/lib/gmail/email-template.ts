/**
 * Local email templates: turns a bank alert email into a transaction with a
 * regex built from a user-written template, no AI call. A template is a real
 * email body with placeholders; see `PLACEHOLDER_PATTERNS`. Pure functions only,
 * so the editor's live check, sync and the review flow share one implementation.
 */

import type { EmailTemplateDateFormat, EmailTemplateDto, ParsedEmailDto } from '@expense-tracker/shared';
import { applyTransactionDay, isValidYmd, toReferenceDate } from '../ai/gmail-extractor';

/** Only this much of the body is searched, so a huge email cannot stall the phone. */
const MAX_BODY_LENGTH = 10_000;

const PLACEHOLDER_PATTERNS: Record<string, string> = {
  '{amount}': '([\\d,]+(?:\\.\\d+)?)',
  '{date}': '(\\d{1,4}[/.-]\\d{1,2}[/.-]\\d{1,4})',
  '{merchant}': '(.+?)',
  '{card_last4}': '(\\d{4})',
  '{any}': '.*?',
};

/** Splits a body into literal text (even indexes) and `{placeholder}` tokens (odd indexes). */
const tokenize = (body: string): string[] => body.trim().split(/(\{\w+\})/);

export interface CompiledTemplate {
  readonly regex: RegExp;
  /** Capture-group names in order, without `{}`. `{any}` is not captured. */
  readonly fields: readonly string[];
}

/** Builds the regex for a template body. Literal text is escaped and any run of whitespace matches any whitespace. */
export function compileTemplate(body: string): CompiledTemplate {
  const fields: string[] = [];
  const source = tokenize(body)
    .map((token) => {
      const pattern = PLACEHOLDER_PATTERNS[token];
      if (!pattern) return token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      if (token !== '{any}') fields.push(token.slice(1, -1));
      return pattern;
    })
    .join('');
  return { regex: new RegExp(source, 'si'), fields };
}

/**
 * Checks a template body before it is saved. Returns the first problem as a
 * message, or null when the body is fine. The adjacency and trailing-merchant
 * rules keep the lazy groups anchored, so a match cannot backtrack badly or
 * capture a single character.
 */
export function validateTemplate(body: string): string | null {
  const tokens = tokenize(body);
  const placeholders = tokens.filter((_, index) => index % 2 === 1);

  const unknown = placeholders.find((token) => !PLACEHOLDER_PATTERNS[token]);
  if (unknown) return `Unknown placeholder ${unknown}`;
  if (!placeholders.includes('{amount}')) return 'The template needs an {amount} placeholder';

  const repeated = placeholders.find((token, index) => token !== '{any}' && placeholders.indexOf(token) !== index);
  if (repeated) return `${repeated} can only be used once`;

  const literals = tokens.filter((_, index) => index % 2 === 0);
  if (literals.slice(1, -1).some((literal) => literal === '')) return 'Put some text between two placeholders';
  if (placeholders.at(-1) === '{merchant}' && literals.at(-1)?.trim() === '') return 'Add some text after {merchant} so it knows where the name ends';
  return null;
}

/** Reads `text` (as captured by `{date}`) in the given order into `yyyy-mm-dd`, or null when it is not a real date. */
export function parseTemplateDate(text: string, format: EmailTemplateDateFormat): string | null {
  const [first, second, third] = text.split(/[/.-]/);
  if (!first || !second || !third) return null;
  const [year, month, day] = format === 'YMD' ? [first, second, third] : format === 'MDY' ? [third, first, second] : [third, second, first];
  const ymd = `${year.length === 2 ? `20${year}` : year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isValidYmd(ymd) ? ymd : null;
}

export interface PlaceholderSuggestion {
  readonly token: '{amount}' | '{date}' | '{card_last4}';
  /** The text in the body that the placeholder would replace. */
  readonly value: string;
  readonly start: number;
  readonly end: number;
  /** Set when the digits of a date make its order clear, e.g. a 4 digit year first or a day above 12. */
  readonly dateFormat?: EmailTemplateDateFormat;
}

// Each regex ends with its one capture group, so the value's position is the end of the match.
const SUGGESTERS: readonly { token: PlaceholderSuggestion['token']; regex: RegExp }[] = [
  { token: '{amount}', regex: /(?:\b(?:amount|amt|total|debited|spent|paid|purchase|bdt|tk|usd)|[৳$])\W{0,3}(\d[\d,]*(?:\.\d+)?)(?![\d,./-]*\d)/i },
  { token: '{date}', regex: /\b(\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4})\b/ },
  { token: '{card_last4}', regex: /(?:[*x•]{2,}|\bending(?: in| with)?\s+)(\d{4})(?!\d)/i },
];

const guessDateFormat = (date: string): EmailTemplateDateFormat | undefined => {
  const [first, second] = date.split(/[/.-]/);
  if (first.length === 4) return 'YMD';
  if (Number(first) > 12) return 'DMY';
  if (Number(second) > 12) return 'MDY';
  return undefined;
};

/**
 * Finds the amount, date and card digits in a body that still has real values, so the editor can offer to turn
 * them into placeholders. Merchant is not guessed. A placeholder already in the body is not suggested again.
 * Only the first hit of each kind is returned, in the order they appear.
 */
export function suggestPlaceholders(body: string): PlaceholderSuggestion[] {
  return SUGGESTERS.flatMap(({ token, regex }) => {
    const match = body.includes(token) ? null : regex.exec(body);
    if (!match) return [];
    const value = match[1];
    const start = match.index + match[0].length - value.length;
    return [{ token, value, start, end: start + value.length, dateFormat: token === '{date}' ? guessDateFormat(value) : undefined }];
  }).sort((a, b) => a.start - b.start);
}

export interface TemplateMatch {
  readonly amount: number;
  /** `yyyy-mm-dd` read from the body, or null when the template has no `{date}` or it is not a real date. */
  readonly date: string | null;
  readonly merchant: string | null;
  readonly cardLast4: string | null;
}

/** Runs one template on an email body. Null when it does not fit or the amount is not a positive number. */
export function matchTemplate(template: Pick<EmailTemplateDto, 'body' | 'dateFormat'>, bodyText: string): TemplateMatch | null {
  const { regex, fields } = compileTemplate(template.body);
  const hit = regex.exec(bodyText.slice(0, MAX_BODY_LENGTH));
  if (!hit) return null;

  const captured = Object.fromEntries(fields.map((field, index) => [field, hit[index + 1]]));
  const amount = Number((captured.amount ?? '').replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  return {
    amount,
    date: captured.date ? parseTemplateDate(captured.date, template.dateFormat) : null,
    merchant: captured.merchant?.replace(/\s+/g, ' ').trim() || null,
    cardLast4: captured.card_last4 ?? null,
  };
}

export interface TemplateParseResult {
  readonly template: EmailTemplateDto;
  readonly parsed: ParsedEmailDto;
  /** False when the date came from Gmail's received time because the body had none. */
  readonly dateFromBody: boolean;
}

/**
 * Tries the templates in order and returns the first that fits. The date is the
 * one in the body, else the day Gmail received the email; a billing day then
 * shifts it. `tagIds` holds the template's tag only if the user still has it.
 */
export function parseWithTemplates(templates: readonly EmailTemplateDto[], email: { bodyText: string; emailDate: string | null }, userTagIds: ReadonlySet<string>): TemplateParseResult | null {
  for (const template of templates) {
    const match = matchTemplate(template, email.bodyText);
    if (!match) continue;

    const date = match.date ?? toReferenceDate(email.emailDate);
    return {
      template,
      dateFromBody: match.date !== null,
      parsed: {
        title: match.merchant ?? template.name,
        amount: match.amount,
        type: template.type,
        date: template.billingDay ? applyTransactionDay(date, template.billingDay) : date,
        tagIds: template.tagId && userTagIds.has(template.tagId) ? [template.tagId] : [],
      },
    };
  }
  return null;
}
