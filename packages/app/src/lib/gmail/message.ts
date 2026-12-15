/**
 * Parses raw RFC 822 messages fetched over IMAP. The input is a latin1 string
 * (1 char = 1 byte); bytes are decoded with TextDecoder, which Hermes and Node have.
 */

/** Normalised, decoded view of a Gmail message the AI extractor reads from. */
export interface GmailMessageContent {
  from: string;
  subject: string;
  bodyText: string;
  /** The message `Date` header, used as a date fallback. */
  emailDate: string | null;
}

interface MimePart {
  headers: Map<string, string>;
  body: string;
}

/** Collapses HTML to readable text so the AI sees the alert text, not markup. */
const stripHtml = (html: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style[^>]*>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Decodes a latin1 byte string in the given charset; unknown charsets keep the raw text. */
const decodeCharset = (binary: string, charset: string): string => {
  try {
    return new TextDecoder(charset).decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return binary;
  }
};

/** Quoted-printable to a latin1 byte string (soft line breaks removed). */
const decodeQuotedPrintable = (text: string): string => text.replace(/=\r?\n/g, '').replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));

const decodeBase64 = (text: string): string => atob(text.replace(/[^A-Za-z0-9+/]/g, ''));

/** Splits headers from body at the first blank line; headers are unfolded and keyed by lowercase name (first wins). */
const parsePart = (raw: string): MimePart => {
  const split = raw.search(/\r?\n\r?\n/);
  const head = split === -1 ? raw : raw.slice(0, split);
  const body = split === -1 ? '' : raw.slice(split).replace(/^\r?\n\r?\n/, '');
  const headers = new Map<string, string>();
  for (const line of head.replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/)) {
    const colon = line.indexOf(':');
    const name = line.slice(0, colon).trim().toLowerCase();
    if (colon > 0 && !headers.has(name)) headers.set(name, line.slice(colon + 1).trim());
  }
  return { headers, body };
};

/** Decodes RFC 2047 encoded words (B and Q); whitespace between adjacent encoded words is dropped. */
const decodeEncodedWords = (value: string): string =>
  value.replace(/(=\?[^?\s]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, '$1').replace(/=\?([^?\s]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset: string, encoding: string, text: string) => {
    try {
      const binary = encoding.toLowerCase() === 'b' ? decodeBase64(text) : decodeQuotedPrintable(text.replace(/_/g, ' '));
      return decodeCharset(binary, charset);
    } catch {
      return text;
    }
  });

/** Reads a `; name=value` parameter (quoted or not) from a Content-Type style header. */
const readParam = (header: string, name: string): string | undefined => {
  const match = header.match(new RegExp(`;\\s*${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]*))`, 'i'));
  return match ? (match[1] ?? match[2]) : undefined;
};

/**
 * Walks the MIME tree gathering decoded text from every text part (plain text as
 * is, HTML stripped to text), skipping attachments and non-text parts.
 */
const collectText = (part: MimePart): string[] => {
  const contentType = part.headers.get('content-type') ?? 'text/plain';
  const mimeType = contentType.split(';')[0].trim().toLowerCase();
  if (/^attachment/i.test(part.headers.get('content-disposition') ?? '')) return [];

  if (mimeType.startsWith('multipart/')) {
    const boundary = readParam(contentType, 'boundary');
    if (!boundary) return [];
    // The first chunk is the preamble and the one starting with "--" is the closing delimiter.
    const chunks = `\n${part.body}`.split(`\n--${boundary}`).slice(1);
    return chunks.filter((chunk) => !chunk.startsWith('--')).flatMap((chunk) => collectText(parsePart(chunk.replace(/^[ \t]*\r?\n/, ''))));
  }

  if (!mimeType.startsWith('text/')) return [];
  const encoding = (part.headers.get('content-transfer-encoding') ?? '7bit').trim().toLowerCase();
  const bytes = encoding === 'base64' ? decodeBase64(part.body) : encoding === 'quoted-printable' ? decodeQuotedPrintable(part.body) : part.body;
  const text = decodeCharset(bytes, readParam(contentType, 'charset') ?? 'utf-8');
  const result = (mimeType === 'text/html' ? stripHtml(text) : text).trim();
  return result ? [result] : [];
};

/** Parses raw RFC 822 (latin1 string, 1 char = 1 byte). Works on headers-only input too (bodyText ''). */
export const parseRawMessage = (raw: string): GmailMessageContent => {
  const message = parsePart(raw);
  return {
    from: decodeEncodedWords(message.headers.get('from') ?? ''),
    subject: decodeEncodedWords(message.headers.get('subject') ?? ''),
    bodyText: collectText(message).join('\n').trim(),
    emailDate: message.headers.get('date') ?? null,
  };
};
