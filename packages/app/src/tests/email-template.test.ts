import type { EmailTemplateDto } from '@expense-tracker/shared';
import { compileTemplate, matchTemplate, parseTemplateDate, parseWithTemplates, suggestPlaceholders, validateTemplate } from '../lib/gmail/email-template';

const CREDIT_BODY = 'Your City Bank Visa credit card ending {card_last4} was used for BDT {amount} at {merchant} on {date}. If this was not you{any}';
const CREDIT_EMAIL = 'Dear Customer,\nYour City Bank Visa credit card ending 4821 was used for BDT 3,450.00 at DARAZ BD on 27/12/2026. If this was not you, call 16123.';
const DEBIT_BODY = 'Your City Bank debit card ending {card_last4} was charged BDT {amount} at {merchant} on {date}.{any}';
const DEBIT_EMAIL = 'Your City Bank debit card ending 1190 was charged BDT 820.00 at SHWAPNO on 12/12/2026. Thank you.';

const template = (overrides: Partial<EmailTemplateDto> = {}): EmailTemplateDto => ({
  id: 't1',
  watcherId: 'w1',
  name: 'City Bank credit card',
  body: CREDIT_BODY,
  dateFormat: 'DMY',
  type: 'expense',
  tagIds: [],
  billingDay: null,
  sampleEmail: null,
  ...overrides,
});

describe('matchTemplate', () => {
  it('reads the credit card sample', () => {
    expect(matchTemplate(template(), CREDIT_EMAIL)).toEqual({ amount: 3450, date: '2026-12-27', merchant: 'DARAZ BD', cardLast4: '4821' });
  });

  it('reads the debit card sample', () => {
    expect(matchTemplate(template({ body: DEBIT_BODY }), DEBIT_EMAIL)).toEqual({ amount: 820, date: '2026-12-12', merchant: 'SHWAPNO', cardLast4: '1190' });
  });

  it('strips thousands separators, including the lakh style', () => {
    expect(matchTemplate(template({ body: 'Paid BDT {amount} to X' }), 'Paid BDT 1,00,000.50 to X')?.amount).toBe(100000.5);
  });

  it('matches a one-line (HTML-flattened) email and ignores case', () => {
    expect(matchTemplate(template({ body: 'Paid\nBDT {amount}\nto X' }), 'PAID BDT 5 TO x')?.amount).toBe(5);
  });

  it('returns null when the email does not fit', () => {
    expect(matchTemplate(template(), 'Your OTP is 123456')).toBeNull();
  });

  it('returns null for a zero amount', () => {
    expect(matchTemplate(template({ body: 'Paid BDT {amount}' }), 'Paid BDT 0.00')).toBeNull();
  });

  it('gives a null date when the template has no {date}', () => {
    expect(matchTemplate(template({ body: 'Paid BDT {amount} to X' }), 'Paid BDT 9 to X')?.date).toBeNull();
  });

  it('gives a null date when the date is not a real one', () => {
    expect(matchTemplate(template({ body: 'Paid {amount} on {date}.' }), 'Paid 9 on 31/02/2026.')).toEqual(expect.objectContaining({ amount: 9, date: null }));
  });

  it('stays fast on a large body with no match', () => {
    const started = Date.now();
    expect(matchTemplate(template(), `Your City Bank Visa credit card ending ${'1234 '.repeat(5000)}`)).toBeNull();
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('parseTemplateDate', () => {
  it.each([
    ['27/12/2026', 'DMY', '2026-12-27'],
    ['12/27/2026', 'MDY', '2026-12-27'],
    ['2026-12-27', 'YMD', '2026-12-27'],
    ['27.12.26', 'DMY', '2026-12-27'],
    ['31/02/2026', 'DMY', null],
    ['27/13/2026', 'DMY', null],
  ] as const)('reads %s as %s', (text, format, expected) => {
    expect(parseTemplateDate(text, format)).toBe(expected);
  });
});

describe('parseWithTemplates', () => {
  const email = { bodyText: CREDIT_EMAIL, emailDate: '2026-12-01T10:00:00.000Z' };
  const tags = new Set(['tag-1']);

  it('logs an income when the template type is income', () => {
    expect(parseWithTemplates([template({ type: 'income' })], email, tags)?.parsed.type).toBe('income');
  });

  it('uses the merchant as the title, the body date and the template tag', () => {
    const result = parseWithTemplates([template({ tagIds: ['tag-1'] })], email, tags);
    expect(result?.parsed).toEqual({ title: 'DARAZ BD', amount: 3450, type: 'expense', date: '2026-12-27', tagIds: ['tag-1'] });
    expect(result?.dateFromBody).toBe(true);
  });

  it('moves a purchase after the billing day to next month', () => {
    expect(parseWithTemplates([template({ billingDay: 25 })], email, tags)?.parsed.date).toBe('2027-01-25');
  });

  it('keeps a purchase on or before the billing day in the same month', () => {
    expect(parseWithTemplates([template({ billingDay: 27 })], email, tags)?.parsed.date).toBe('2026-12-27');
  });

  it('clamps billing day 31 to the last day of a short month', () => {
    const feb = { bodyText: 'Paid BDT 5 on 10/02/2027.', emailDate: null };
    expect(parseWithTemplates([template({ body: 'Paid BDT {amount} on {date}.', billingDay: 31 })], feb, tags)?.parsed.date).toBe('2027-02-28');
  });

  it("falls back to Gmail's date when the template has no {date}", () => {
    const result = parseWithTemplates([template({ body: 'Paid BDT {amount} to X' })], { bodyText: 'Paid BDT 9 to X', emailDate: '2026-12-01T10:00:00.000Z' }, tags);
    expect(result?.parsed.date).toBe('2026-12-01');
    expect(result?.dateFromBody).toBe(false);
  });

  it("falls back to Gmail's date when the body date is not real, then applies the billing day", () => {
    const result = parseWithTemplates([template({ body: 'Paid {amount} on {date}.', billingDay: 25 })], { bodyText: 'Paid 9 on 31/02/2026.', emailDate: '2026-12-01' }, tags);
    expect(result?.parsed.date).toBe('2026-12-25');
  });

  it('falls back to the template name when there is no merchant', () => {
    expect(parseWithTemplates([template({ body: 'Paid BDT {amount} to X' })], { bodyText: 'Paid BDT 9 to X', emailDate: null }, tags)?.parsed.title).toBe('City Bank credit card');
  });

  it('lets the first matching template win', () => {
    const first = template({ id: 'a', name: 'First', body: 'BDT {amount}' });
    const second = template({ id: 'b', name: 'Second', body: 'BDT {amount} at {merchant} on {date}.{any}' });
    expect(parseWithTemplates([first, second], email, tags)?.template.id).toBe('a');
  });

  it('skips a template that does not fit and uses the next', () => {
    expect(parseWithTemplates([template({ id: 'a', body: 'Nothing like this {amount}' }), template({ id: 'b' })], email, tags)?.template.id).toBe('b');
  });

  it('keeps every tag of a template and drops the ones the user no longer has', () => {
    const both = new Set(['tag-1', 'tag-2']);
    expect(parseWithTemplates([template({ tagIds: ['tag-1', 'gone', 'tag-2'] })], email, both)?.parsed.tagIds).toEqual(['tag-1', 'tag-2']);
  });

  it('drops a tag the user no longer has', () => {
    expect(parseWithTemplates([template({ tagIds: ['gone'] })], email, tags)?.parsed.tagIds).toEqual([]);
  });

  it('returns null when nothing matches', () => {
    expect(parseWithTemplates([template()], { bodyText: 'Hello', emailDate: null }, tags)).toBeNull();
  });
});

describe('validateTemplate', () => {
  it('accepts both sample bodies', () => {
    expect(validateTemplate(CREDIT_BODY)).toBeNull();
    expect(validateTemplate(DEBIT_BODY)).toBeNull();
  });

  it.each([
    ['a body without {amount}', 'Paid on {date}.', 'needs an {amount}'],
    ['an unknown placeholder', 'Paid {amount} {foo} end', 'Unknown placeholder {foo}'],
    ['a repeated placeholder', 'Paid {amount} then {amount} end', '{amount} can only be used once'],
    ['two placeholders with nothing between', 'Paid {amount}{merchant} end', 'text between two placeholders'],
    ['a trailing {merchant}', 'Paid {amount} at {merchant}', 'after {merchant}'],
  ])('rejects %s', (_label, body, message) => {
    expect(validateTemplate(body)).toContain(message);
  });

  it('allows {any} more than once and as the last placeholder', () => {
    expect(validateTemplate('Hi{any}paid {amount} ok{any}')).toBeNull();
  });
});

describe('compileTemplate', () => {
  it('escapes regex characters in the literal text', () => {
    expect(compileTemplate('Total (BDT) {amount}.').regex.test('Total (BDT) 5.')).toBe(true);
    expect(compileTemplate('Total (BDT) {amount}.').regex.test('Total BDT 5.')).toBe(false);
  });
});

describe('suggestPlaceholders', () => {
  const EBL =
    'Thank you for banking with Eastern Bank PLC. From Account/Card Number 106144***5681 Account/Card Holder Name AM ALI AHNAF Transfer Amount 4609 Transaction Currency BDT Transaction Date & Time 2026-12-14 11:04:18 Transaction Type Bills Pay - WASA';

  const apply = (body: string): string => {
    const suggestions = suggestPlaceholders(body);
    return [...suggestions].sort((a, b) => b.start - a.start).reduce((text, s) => text.slice(0, s.start) + s.token + text.slice(s.end), body);
  };

  it('finds the amount, date and card digits in a table email', () => {
    expect(suggestPlaceholders(EBL).map((s) => [s.token, s.value, s.dateFormat])).toEqual([
      ['{card_last4}', '5681', undefined],
      ['{amount}', '4609', undefined],
      ['{date}', '2026-12-14', 'YMD'],
    ]);
  });

  it('gives a template that matches the email it came from', () => {
    const body = apply(CREDIT_EMAIL);
    expect(body).toContain('ending {card_last4}');
    expect(body).toContain('BDT {amount}');
    expect(body).toContain('on {date}.');
    expect(matchTemplate(template({ body: body.replace('at DARAZ BD', 'at {merchant}') }), CREDIT_EMAIL)).toEqual({ amount: 3450, date: '2026-12-27', merchant: 'DARAZ BD', cardLast4: '4821' });
  });

  it('reads the date order only when the digits make it clear', () => {
    expect(suggestPlaceholders('on 27/12/2026')[0].dateFormat).toBe('DMY');
    expect(suggestPlaceholders('on 12/27/2026')[0].dateFormat).toBe('MDY');
    expect(suggestPlaceholders('on 03/04/2026')[0].dateFormat).toBeUndefined();
  });

  it('does not suggest a placeholder that is already in the body', () => {
    expect(suggestPlaceholders('Transfer Amount {amount} on 2026-12-14').map((s) => s.token)).toEqual(['{date}']);
  });

  it('does not take part of a date or a phone number as the amount', () => {
    expect(suggestPlaceholders('Total 2026-12-14. Call +88-096-777-16230')).toEqual([expect.objectContaining({ token: '{date}' })]);
  });

  it('suggests nothing for a body with no real values', () => {
    expect(suggestPlaceholders('Hello there')).toEqual([]);
  });
});
