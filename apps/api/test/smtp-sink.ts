import { once } from 'node:events';
import { type AddressInfo, createServer, type Server, type Socket } from 'node:net';

export interface ReceivedEmail {
  to: string;
  subject: string;
  headers: string;
  html: string;
  text: string;
}

type Reply = 'accept' | 'temporary failure' | 'permanent failure';

function decode(headers: string, body: string): string {
  const encoding = /^content-transfer-encoding: *(\S+)/im.exec(headers)?.[1]?.toLowerCase();
  if (encoding === 'base64') return Buffer.from(body, 'base64').toString();
  if (encoding !== 'quoted-printable') return body;
  const bytes = body
    .replace(/=\r\n/g, '')
    .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, 'latin1').toString();
}

function split(message: string): [headers: string, body: string] {
  const end = message.indexOf('\r\n\r\n');
  return [message.slice(0, end).replace(/\r\n[ \t]+/g, ' '), message.slice(end + 4)];
}

function parse(to: string, message: string): ReceivedEmail {
  const [headers, body] = split(message);
  const boundary = /boundary="?([^";\r\n]+)/.exec(headers)?.[1] ?? '';
  const parts = body.split(`--${boundary}`).map((part) => split(part.replace(/^\r\n/, '')));
  const find = (type: string) => {
    const part = parts.find(([partHeaders]) => partHeaders.toLowerCase().includes(type));
    return part ? decode(...part).trim() : '';
  };
  const subject = /^subject: (.*)$/im.exec(headers)?.[1] ?? '';
  return { to, subject, headers, html: find('text/html'), text: find('text/plain') };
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
          send('250 stored');
        } else if (/^RCPT/i.test(content)) {
          this.attempts++;
          recipient = /<(.*?)>/.exec(content)?.[1] ?? '';
          if (this.reply === 'accept') send('250 ok');
          else send(this.reply === 'temporary failure' ? '451 try later' : `550 no ${recipient}`);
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
