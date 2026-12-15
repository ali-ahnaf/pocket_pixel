import { createImapSession, ImapAuthError, type ImapSession, type ImapSocket } from '../lib/imap/client';

type Respond = (tag: string, command: string) => string | null;

// Fake socket: replays what `respond` returns for each command, cut into small chunks so the
// client has to reassemble lines and literals. `null` means the server stays silent.
const fakeServer = (respond: Respond, greeting = '* OK Gimap ready\r\n') => {
  const sent: string[] = [];
  const handlers: { data?: (data: string) => void; close?: () => void } = {};
  let destroyed = false;
  const emit = (text: string): void => {
    for (let i = 0; i < text.length; i += 7) {
      const chunk = text.slice(i, i + 7);
      setImmediate(() => handlers.data?.(chunk));
    }
  };
  const socket: ImapSocket = {
    on: (event: string, listener: unknown) => {
      if (event === 'data' || event === 'close') handlers[event] = listener as never;
    },
    write: (line: string) => {
      sent.push(line.trimEnd());
      const [tag, ...rest] = line.trimEnd().split(' ');
      const response = respond(tag, rest.join(' '));
      if (response !== null) emit(response);
    },
    destroy: () => {
      destroyed = true;
    },
  };
  setImmediate(() => emit(greeting));
  return { connect: () => socket, sent, isDestroyed: () => destroyed, closeFromServer: () => handlers.close?.() };
};

const login = { host: 'imap.gmail.com', user: 'me@gmail.com', password: 'abcdefghijklmnop' };

const open = (respond: Respond, timeoutMs?: number) => {
  const server = fakeServer((tag, command) => {
    if (command.startsWith('LOGIN')) return `${tag} OK me@gmail.com authenticated (Success)\r\n`;
    return respond(tag, command);
  });
  return { server, session: createImapSession(server.connect, timeoutMs)(login) };
};

describe('imap client', () => {
  it('waits for the greeting then logs in with quoted credentials', async () => {
    const server = fakeServer((tag) => `${tag} OK authenticated\r\n`);
    await createImapSession(server.connect)({ ...login, password: 'p"a\\ss' });
    expect(server.sent).toEqual(['a1 LOGIN "me@gmail.com" "p\\"a\\\\ss"']);
  });

  it('throws ImapAuthError when LOGIN is answered NO, without leaking the password', async () => {
    const server = fakeServer((tag) => `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials (Failure)\r\n`);
    const error = await createImapSession(server.connect)(login).catch((e: Error) => e);
    expect(error).toBeInstanceOf(ImapAuthError);
    expect((error as Error).message).toContain('Invalid credentials');
    expect((error as Error).message).not.toContain(login.password);
    expect(server.isDestroyed()).toBe(true);
  });

  it('throws a plain error with the server text on BAD', async () => {
    const server = fakeServer((tag) => `${tag} BAD Too many commands\r\n`);
    const error = await createImapSession(server.connect)(login).catch((e: Error) => e);
    expect(error).not.toBeInstanceOf(ImapAuthError);
    expect((error as Error).message).toBe('IMAP LOGIN failed: Too many commands');
  });

  it('lists folders: quoted, with spaces, literal, and \\Noselect', async () => {
    const { session } = open((tag) =>
      [
        '* LIST (\\HasNoChildren) "/" "INBOX"\r\n',
        '* LIST (\\Noselect \\HasChildren) "/" "[Gmail]"\r\n',
        '* LIST (\\HasNoChildren) "/" "[Gmail]/Sent Mail"\r\n',
        '* LIST (\\HasNoChildren) "/" {9}\r\nBanks/EBL\r\n',
        `${tag} OK Success\r\n`,
      ].join(''),
    );
    expect(await (await session).listFolders()).toEqual([
      { path: 'INBOX', selectable: true },
      { path: '[Gmail]', selectable: false },
      { path: '[Gmail]/Sent Mail', selectable: true },
      { path: 'Banks/EBL', selectable: true },
    ]);
  });

  it('examines a folder and parses SEARCH results', async () => {
    const { server, session } = open((tag, command) => {
      if (command.startsWith('UID SEARCH SINCE')) return `* SEARCH 4 9 15\r\n${tag} OK SEARCH completed\r\n`;
      if (command.startsWith('UID SEARCH X-GM-MSGID')) return `* SEARCH\r\n${tag} OK SEARCH completed\r\n`;
      return `${tag} OK ok\r\n`;
    });
    const s = await session;
    await s.examine('Banks/EBL');
    expect(await s.searchSince(new Date('2026-01-05T23:30:00Z'))).toEqual([4, 9, 15]);
    expect(await s.searchGmailMessageId('1278455344230334865')).toEqual([]);
    await expect(s.searchGmailMessageId('1 OR ALL')).rejects.toThrow('Invalid Gmail message id');
    expect(server.sent.slice(1)).toEqual(['a2 EXAMINE "Banks/EBL"', 'a3 UID SEARCH SINCE 05-Jan-2026', 'a4 UID SEARCH X-GM-MSGID 1278455344230334865']);
  });

  it('does not end a FETCH early when a literal contains a tagged-looking line', async () => {
    const body1 = 'From: a@b.com\r\nSubject: hi\r\n\r\na4 OK fake\r\nstill body\r\n';
    const body2 = 'From: c@d.com\r\n\r\n';
    const { session } = open((tag) =>
      tag === 'a4'
        ? [
            `* 1 FETCH (UID 11 X-GM-MSGID 1278455344230334865 INTERNALDATE "17-Jul-1996 02:44:25 -0700" BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {${body1.length}}\r\n${body1})\r\n`,
            `* 2 FETCH (BODY[HEADER.FIELDS (FROM SUBJECT DATE)] {${body2.length}}\r\n${body2} UID 12 X-GM-MSGID 99 INTERNALDATE "01-Jan-2026 10:00:00 +0600")\r\n`,
            `${tag} OK Success\r\n`,
          ].join('')
        : `${tag} OK ok\r\n`,
    );
    const s = await session;
    await s.examine('INBOX');
    await s.searchSince(new Date());
    expect(await s.fetchHeaders([11, 12])).toEqual([
      { uid: 11, gmailMessageId: '1278455344230334865', internalDate: '1996-07-17T09:44:25.000Z', raw: body1 },
      { uid: 12, gmailMessageId: '99', internalDate: '2026-01-01T04:00:00.000Z', raw: body2 },
    ]);
  });

  it('skips the round trip for no uids and returns null when the message is gone', async () => {
    const { server, session } = open((tag) => `${tag} OK Success\r\n`);
    const s = await session;
    expect(await s.fetchHeaders([])).toEqual([]);
    expect(server.sent).toHaveLength(1);
    expect(await s.fetchFull(7)).toBeNull();
    expect(server.sent[1]).toBe('a2 UID FETCH 7 (X-GM-MSGID INTERNALDATE BODY.PEEK[])');
  });

  it('rejects and destroys the socket when a command times out', async () => {
    const { server, session } = open(() => null, 20);
    const s: ImapSession = await session;
    await expect(s.examine('INBOX')).rejects.toThrow('timed out');
    expect(server.isDestroyed()).toBe(true);
  });

  it('rejects pending work when the connection closes', async () => {
    const { server, session } = open(() => null);
    const s = await session;
    const pending = s.listFolders();
    server.closeFromServer();
    await expect(pending).rejects.toThrow('IMAP connection closed');
  });

  it('logout never throws, even after the connection failed', async () => {
    const { server, session } = open(() => null);
    const s = await session;
    server.closeFromServer();
    await expect(s.logout()).resolves.toBeUndefined();
  });
});
