// Minimal IMAP4rev1 client over a TLS socket (Gmail only for now). One command in flight at a time.
// All data is kept as latin1 strings so 1 char = 1 byte, which is what IMAP literals ({n}) count in.

export interface ImapFolder {
  readonly path: string;
  readonly selectable: boolean;
}

export interface ImapMessage {
  readonly uid: number;
  /** Gmail X-GM-MSGID, decimal string. */
  readonly gmailMessageId: string;
  /** ISO 8601, from INTERNALDATE. */
  readonly internalDate: string;
  /** Fetched section as a latin1 string (headers only, or full RFC 822). */
  readonly raw: string;
}

export interface ImapSession {
  listFolders(): Promise<ImapFolder[]>;
  examine(folder: string): Promise<void>;
  searchSince(date: Date): Promise<number[]>;
  searchGmailMessageId(id: string): Promise<number[]>;
  fetchHeaders(uids: number[]): Promise<ImapMessage[]>;
  fetchFull(uid: number): Promise<ImapMessage | null>;
  /** LOGOUT then close. Never throws. */
  logout(): Promise<void>;
}

export interface ImapLogin {
  readonly host: string;
  readonly port?: number;
  readonly user: string;
  readonly password: string;
}

/** LOGIN rejected (wrong or revoked app password). */
export class ImapAuthError extends Error {}

/** The server answered a command with NO or BAD, e.g. EXAMINE on a folder that no longer exists. The connection is still usable. */
export class ImapCommandError extends Error {}

export type OpenImapSession = (login: ImapLogin) => Promise<ImapSession>;

/** The part of a TLS socket this client uses; react-native-tcp-socket's TLSSocket satisfies it. */
export interface ImapSocket {
  on(event: 'data', listener: (data: string | { toString(encoding: 'latin1'): string }) => void): unknown;
  on(event: 'error', listener: (error: Error) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  write(data: string): unknown;
  destroy(): unknown;
}
export type TlsConnect = (host: string, port: number) => ImapSocket;

interface Reply {
  readonly status: string;
  readonly text: string;
  /** Untagged response lines. A line holds its literals inline, so it may contain CRLFs. */
  readonly lines: readonly string[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const quote = (value: string): string => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

// Returns the index just after the CRLF that ends the response line starting at `from`, skipping over
// any {n} literals (n bytes). -1 when the line, or a literal in it, is not fully buffered yet.
const findLineEnd = (buffer: string, from: number): number => {
  let pos = from;
  for (;;) {
    const eol = buffer.indexOf('\r\n', pos);
    if (eol < 0) return -1;
    const literal = /\{(\d+)\}$/.exec(buffer.slice(pos, eol));
    if (!literal) return eol + 2;
    pos = eol + 2 + Number(literal[1]);
    if (pos > buffer.length) return -1;
  }
};

// A mailbox name token: quoted string, {n} literal (already cut to its n bytes by findLineEnd) or atom.
const readString = (token: string): string => {
  if (token.startsWith('"')) return token.slice(1, token.lastIndexOf('"')).replace(/\\(.)/g, '$1');
  if (token.startsWith('{')) return token.slice(token.indexOf('\r\n') + 2);
  return token;
};

// "17-Jul-1996 02:44:25 -0700" -> "1996-07-17T09:44:25.000Z"
const parseInternalDate = (value: string): string => {
  const m = /(\d{1,2})-(\w{3})-(\d{4}) (\d\d):(\d\d):(\d\d) ([+-])(\d\d)(\d\d)/.exec(value);
  if (!m) return '';
  const offsetMinutes = (m[7] === '-' ? -1 : 1) * (Number(m[8]) * 60 + Number(m[9]));
  return new Date(Date.UTC(Number(m[3]), MONTHS.indexOf(m[2]), Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6])) - offsetMinutes * 60000).toISOString();
};

const parseFolders = (lines: readonly string[]): ImapFolder[] =>
  lines.flatMap((line) => {
    const m = /^\* LIST \(([^)]*)\) (?:"(?:[^"\\]|\\.)*"|NIL) ([\s\S]+)$/.exec(line);
    // ponytail: path stays raw modified UTF-7 (e.g. "&AOk-"); decode only if folder names are shown to users.
    return m ? [{ path: readString(m[2]), selectable: !/\\(noselect|nonexistent)/i.test(m[1]) }] : [];
  });

const parseSearch = (lines: readonly string[]): number[] =>
  lines.flatMap((line) => {
    const m = /^\* SEARCH ?(.*)$/.exec(line);
    return m ? m[1].split(' ').filter(Boolean).map(Number) : [];
  });

const parseFetch = (lines: readonly string[]): ImapMessage[] =>
  lines.flatMap((line) => {
    if (!/^\* \d+ FETCH /.test(line)) return [];
    // Cut the body literal out first so its content cannot be mistaken for FETCH items.
    const body = /BODY\[[^\]]*\](?:<\d+>)? \{(\d+)\}\r\n/.exec(line);
    const start = body ? body.index + body[0].length : 0;
    const end = body ? start + Number(body[1]) : 0;
    const raw = body ? line.slice(start, end) : '';
    const meta = body ? line.slice(0, body.index) + line.slice(end) : line;
    const uid = /\bUID (\d+)/.exec(meta);
    const gmailMessageId = /\bX-GM-MSGID (\d+)/.exec(meta);
    const date = /\bINTERNALDATE "([^"]*)"/.exec(meta);
    return uid && gmailMessageId ? [{ uid: Number(uid[1]), gmailMessageId: gmailMessageId[1], internalDate: parseInternalDate(date?.[1] ?? ''), raw }] : [];
  });

export const createImapSession =
  (connect: TlsConnect, timeoutMs = 30000): OpenImapSession =>
  async ({ host, port = 993, user, password }) => {
    const socket = connect(host, port);
    let buffer = '';
    let tagCount = 0;
    let failure: Error | null = null;
    let pending: { tag: string; lines: string[]; resolve: (reply: Reply) => void; reject: (error: Error) => void } | null = null;

    const fail = (error: Error): void => {
      if (failure) return;
      failure = error;
      socket.destroy();
      pending?.reject(error);
      pending = null;
    };

    // Hands complete response lines to the pending command; the one starting with its tag ends it.
    const drain = (): void => {
      let end: number;
      while (pending && (end = findLineEnd(buffer, 0)) >= 0) {
        const line = buffer.slice(0, end - 2);
        buffer = buffer.slice(end);
        const done = pending;
        if (line.split(' ', 1)[0] === done.tag) {
          pending = null;
          const m = /^\S+ (\w+) ?([\s\S]*)$/.exec(line);
          done.resolve({ status: (m?.[1] ?? '').toUpperCase(), text: m?.[2] ?? '', lines: done.lines });
        } else {
          done.lines.push(line);
        }
      }
    };

    socket.on('data', (data) => {
      buffer += typeof data === 'string' ? data : data.toString('latin1');
      drain();
    });
    socket.on('error', (error) => fail(error));
    socket.on('close', () => fail(new Error('IMAP connection closed')));

    // `line` is the full text to write; the greeting passes none and is tagged '*'.
    const send = (tag: string, line?: string): Promise<Reply> =>
      new Promise((resolve, reject) => {
        if (failure) return reject(failure);
        const timer = setTimeout(() => fail(new Error('IMAP command timed out')), timeoutMs);
        pending = {
          tag,
          lines: [],
          resolve: (reply) => (clearTimeout(timer), resolve(reply)),
          reject: (error) => (clearTimeout(timer), reject(error)),
        };
        if (line) socket.write(`${line}\r\n`);
        drain();
      });

    const exec = (command: string): Promise<Reply> => {
      const tag = `a${++tagCount}`;
      return send(tag, `${tag} ${command}`);
    };

    // Never put the command's arguments in the message: LOGIN carries the password.
    const failed = (command: string, reply: Reply): Error => new ImapCommandError(`IMAP ${/^(UID )?\w+/.exec(command)?.[0]} failed: ${reply.text}`);

    const run = async (command: string): Promise<readonly string[]> => {
      const reply = await exec(command);
      if (reply.status !== 'OK') throw failed(command, reply);
      return reply.lines;
    };

    try {
      const greeting = await send('*');
      if (greeting.status !== 'OK' && greeting.status !== 'PREAUTH') throw new Error(`IMAP server refused the connection: ${greeting.text}`);
      const login = await exec(`LOGIN ${quote(user)} ${quote(password)}`);
      if (login.status === 'NO') throw new ImapAuthError(login.text);
      if (login.status !== 'OK') throw failed('LOGIN', login);
    } catch (error) {
      socket.destroy();
      throw error;
    }

    return {
      listFolders: async () => parseFolders(await run('LIST "" "*"')),
      examine: async (folder) => void (await run(`EXAMINE ${quote(folder)}`)),
      searchSince: async (date) => parseSearch(await run(`UID SEARCH SINCE ${date.toUTCString().slice(5, 16).replace(/ /g, '-')}`)),
      searchGmailMessageId: async (id) => {
        if (!/^\d+$/.test(id)) throw new Error('Invalid Gmail message id');
        return parseSearch(await run(`UID SEARCH X-GM-MSGID ${id}`));
      },
      fetchHeaders: async (uids) => (uids.length === 0 ? [] : parseFetch(await run(`UID FETCH ${uids.join(',')} (X-GM-MSGID INTERNALDATE BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])`))),
      fetchFull: async (uid) => parseFetch(await run(`UID FETCH ${uid} (X-GM-MSGID INTERNALDATE BODY.PEEK[])`))[0] ?? null,
      logout: async () => {
        try {
          await exec('LOGOUT');
        } catch {
          // already failed or closed, nothing to log out of
        }
        socket.destroy();
      },
    };
  };

// Lazy require keeps the native module out of Jest, which injects a fake socket instead.
const defaultConnect: TlsConnect = (host, port) => {
  // The package ends with `module.exports = {...}`, which replaces its `export default`: at runtime require returns
  // the object its types call `default`, and `.default` itself is undefined.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { connectTLS } = require('react-native-tcp-socket') as (typeof import('react-native-tcp-socket'))['default'];
  return connectTLS({ host, port });
};

export const openImapSession: OpenImapSession = createImapSession(defaultConnect);
