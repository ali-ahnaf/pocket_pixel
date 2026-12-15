import { parseRawMessage } from '../lib/gmail/message';

const crlf = (lines: string[]): string => lines.join('\r\n');

/** Encodes text as UTF-8 bytes in a latin1 string, the way the IMAP client hands it over. */
const asLatin1 = (text: string): string => encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

describe('parseRawMessage', () => {
  it('reads a multipart/alternative message with quoted-printable utf-8 parts', () => {
    const raw = crlf([
      'Date: Mon, 14 Dec 2026 09:30:00 +0600',
      'From: City Bank <alerts@citybank.com>',
      'subject: Card alert',
      'Content-Type: multipart/alternative; boundary="000000000000abc"',
      '',
      '--000000000000abc',
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'You spent =E0=A7=B3500 at DARAZ, this line is long and wraps =',
      'onto the next one.',
      '--000000000000abc',
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      '<div dir=3D"ltr">You spent =E0=A7=B3500 at <b>DARAZ</b></div>',
      '--000000000000abc--',
      '',
    ]);

    const result = parseRawMessage(raw);

    expect(result.from).toBe('City Bank <alerts@citybank.com>');
    expect(result.subject).toBe('Card alert');
    expect(result.emailDate).toBe('Mon, 14 Dec 2026 09:30:00 +0600');
    expect(result.bodyText).toBe('You spent ৳500 at DARAZ, this line is long and wraps onto the next one.\nYou spent ৳500 at DARAZ');
  });

  it('decodes a base64 text/html single part and unfolds headers', () => {
    const html = '<html><style>p{color:red}</style><body><p>Paid &amp; done&nbsp;BDT 120</p></body></html>';
    const raw = crlf([
      'Date: Tue, 15 Dec 2026 10:00:00 +0000',
      'From: Bank',
      'Subject: A very long',
      ' folded subject',
      'Content-Type: text/html;',
      '  charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      btoa(asLatin1(html)),
    ]);

    const result = parseRawMessage(raw);

    expect(result.subject).toBe('A very long folded subject');
    expect(result.bodyText).toBe('Paid & done BDT 120');
  });

  it('skips attachments and non-text parts in nested multipart/mixed', () => {
    const raw = crlf([
      'From: a@b.com',
      'Subject: Statement',
      'Content-Type: multipart/mixed; boundary=outer',
      '',
      'preamble',
      '--outer',
      'Content-Type: multipart/alternative; boundary=inner',
      '',
      '--inner',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Your statement is attached.',
      '--inner',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Your statement is <b>attached</b>.</p>',
      '--inner--',
      '--outer',
      'Content-Type: text/plain; name="notes.txt"',
      'Content-Disposition: attachment; filename="notes.txt"',
      '',
      'SECRET ATTACHMENT TEXT',
      '--outer',
      'Content-Type: application/pdf',
      'Content-Transfer-Encoding: base64',
      '',
      'JVBERi0xLjQ=',
      '--outer--',
      '',
    ]);

    const result = parseRawMessage(raw);

    expect(result.bodyText).toBe('Your statement is attached.\nYour statement is attached .');
    expect(result.bodyText).not.toContain('SECRET');
  });

  it('decodes RFC 2047 B and Q encoded words in Subject and From', () => {
    const b = btoa(asLatin1('Café ৳500'));
    const raw = crlf([`Subject: =?UTF-8?B?${b}?=`, 'From: =?ISO-8859-1?Q?Andr=E9_Bank?= <a@b.com>', 'X-Other: =?UTF-8?Q?x?=', '']);
    expect(parseRawMessage(raw)).toMatchObject({ subject: 'Café ৳500', from: 'André Bank <a@b.com>' });

    const joined = crlf(['Subject: =?UTF-8?Q?Hello_?=', ' =?UTF-8?Q?W=C3=B6rld?= plain', '']);
    expect(parseRawMessage(joined).subject).toBe('Hello Wörld plain');
  });

  it('decodes an 8bit utf-8 body and falls back to raw text for an unknown charset', () => {
    const utf8 = crlf(['Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', asLatin1('Total ৳500')]);
    expect(parseRawMessage(utf8).bodyText).toBe('Total ৳500');

    const unknown = crlf(['Content-Type: text/plain; charset=x-nonsense', '', 'plain ascii']);
    expect(parseRawMessage(unknown).bodyText).toBe('plain ascii');
  });

  it('handles headers-only input', () => {
    const raw = crlf(['From: Bank <a@b.com>', 'Subject: Hi', 'Date: Mon, 14 Dec 2026 09:30:00 +0600', '', '']);

    expect(parseRawMessage(raw)).toEqual({ from: 'Bank <a@b.com>', subject: 'Hi', bodyText: '', emailDate: 'Mon, 14 Dec 2026 09:30:00 +0600' });
  });

  it('returns a null emailDate when there is no Date header', () => {
    const raw = crlf(['From: a@b.com', 'Subject: No date', '', 'body']);

    expect(parseRawMessage(raw).emailDate).toBeNull();
  });
});
