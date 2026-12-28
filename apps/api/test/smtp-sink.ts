import { once } from 'node:events';
import { type AddressInfo, createServer, type Server, type Socket } from 'node:net';

export interface ReceivedEmail {
  to: string;
  subject: string;
  headers: string;
  html: string;
  text: string;
  /** All parts that are neither the HTML nor the plain text. */
  attachments: { headers: string; content: Buffer }[];
}

type Reply =
  | 'accept'
  | 'temporary failure'
  | 'permanent failure'
  /** Stores the message, but never says so. */
  | 'silence'
  /** Stores the message and closes the connection instead of an answer. */
  | 'disconnect';

function decode(headers: string, body: string): Buffer {
  const encoding = /^content-transfer-encoding: *(\S+)/im.exec(headers)?.[1]?.toLowerCase();
  if (encoding === 'base64') return Buffer.from(body, 'base64');
  if (encoding !== 'quoted-printable') return Buffer.from(body, 'latin1');
  const bytes = body
    .replace(/=\r\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, 'latin1');
}

function split(message: string): [headers: string, body: string] {
  const end = message.indexOf('\r\n\r\n');
  return [message.slice(0, end).replace(/\r\n[ \t]+/g, ' '), message.slice(end + 4)];
}

/** Lists the contents of a message. Parts can contain further parts. */
function listParts(message: string): { headers: string; content: Buffer }[] {
  const [headers, body] = split(message);
  const boundary = /^content-type: *multipart\/.*boundary="?([^";\r\n]+)/im.exec(headers)?.[1];
  if (!boundary) return [{ headers, content: decode(headers, body) }];
  // Before the first boundary is a preamble, and after the last one an epilogue.
  const parts = body.split(`--${boundary}`).slice(1, -1);
  return parts.flatMap((part) => listParts(part.replace(/^\r\n/, '')));
}

function parse(to: string, message: string): ReceivedEmail {
  const [headers] = split(message);
  const parts = listParts(message);
  const isType = (type: string) => (part: { headers: string }) =>
    part.headers.toLowerCase().includes(`content-type: ${type}`);
  const find = (type: string) => parts.find(isType(type))?.content.toString().trim() ?? '';
  const subject = /^subject: (.*)$/im.exec(headers)?.[1] ?? '';
  return {
    to,
    subject,
    headers,
    html: find('text/html'),
    text: find('text/plain'),
    attachments: parts.filter((part) => !isType('text/html')(part) && !isType('text/plain')(part)),
  };
}

/** A mail server for tests that keeps messages in memory and can be told to fail. */
export class SmtpSink {
  readonly emails: ReceivedEmail[] = [];
  reply: Reply = 'accept';
  attempts = 0;
  private readonly sockets = new Set<Socket>();

  private constructor(private readonly server: Server) {
    server.on('connection', (socket) => this.serve(socket));
  }

  static async start(): Promise<SmtpSink> {
    const sink = new SmtpSink(createServer());
    sink.server.listen(0, '127.0.0.1');
    await once(sink.server, 'listening');
    return sink;
  }

  /** Settings that make the API use this server. */
  get env(): Record<string, string> {
    const { port } = this.server.address() as AddressInfo;
    return { MAIL_HOST: '127.0.0.1', MAIL_PORT: String(port) };
  }

  sentTo(address: string): ReceivedEmail[] {
    return this.emails.filter(({ to }) => to === address);
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) socket.destroy();
    this.server.close();
    await once(this.server, 'close');
  }

  private serve(socket: Socket): void {
    let buffer = '';
    let recipient = '';
    let isData = false;
    const send = (line: string) => socket.write(`${line}\r\n`);
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    socket.setEncoding('latin1');
    send('220 test ESMTP');
    socket.on('data', (chunk) => {
      buffer += String(chunk);
      for (;;) {
        const end = isData ? '\r\n.\r\n' : '\r\n';
        const index = buffer.indexOf(end);
        if (index < 0) return;
        const content = buffer.slice(0, index);
        buffer = buffer.slice(index + end.length);
        if (isData) {
          isData = false;
          this.emails.push(parse(recipient, content.replace(/^\.\./gm, '.')));
          if (this.reply === 'disconnect') socket.destroy();
          else if (this.reply !== 'silence') send('250 stored');
        } else if (/^RCPT/i.test(content)) {
          this.attempts++;
          recipient = /<(.*?)>/.exec(content)?.[1] ?? '';
          if (this.reply === 'temporary failure') send('451 try later');
          else if (this.reply === 'permanent failure') send(`550 no ${recipient}`);
          else send('250 ok');
        } else if (/^DATA/i.test(content)) {
          isData = true;
          send('354 go ahead');
        } else {
          send(/^QUIT/i.test(content) ? '221 bye' : '250 ok');
        }
      }
    });
  }
}
