import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export const ORIGIN = 'https://app.example.com';
export const PASSWORD = '  Correct horse, bättery 🐎 staple  ';

/** Behaves like a browser on the trusted origin: it stores and sends the refresh cookie. */
export class Client {
  /** Base URL of the authentication endpoints, set by each test file. */
  static defaultUrl = '';

  cookie = '';
  accessToken = '';
  lastSetCookie = '';

  constructor(
    readonly email = `user-${randomUUID()}@example.test`,
    private readonly url = Client.defaultUrl,
  ) {}

  async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(`${this.url}/${path}`, {
      method,
      headers: {
        Origin: ORIGIN,
        'X-CSRF-Protection': '1',
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(this.cookie && { Cookie: this.cookie }),
        ...(this.accessToken && { Authorization: `Bearer ${this.accessToken}` }),
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    this.lastSetCookie = response.headers.get('set-cookie') ?? '';
    if (this.lastSetCookie) {
      const pair = this.lastSetCookie.split(';', 1)[0] ?? '';
      this.cookie = pair.endsWith('=') ? '' : pair;
    }
    const text = await response.text();
    const json = (text ? JSON.parse(text) : {}) as Record<string, unknown>;
    if (typeof json['accessToken'] === 'string') this.accessToken = json['accessToken'];
    return { status: response.status, json, text };
  }

  register(change: Record<string, unknown> = {}) {
    const account = { firstName: 'Alex', lastName: 'Morgan', email: this.email };
    return this.send('POST', 'register', { ...account, password: PASSWORD, ...change });
  }

  login(password = PASSWORD, headers?: Record<string, string>) {
    return this.send('POST', 'login', { email: this.email, password }, headers);
  }

  /** A second browser of the same user. */
  async signInElsewhere(): Promise<Client> {
    const other = new Client(this.email, this.url);
    assert.equal((await other.login()).status, 200);
    return other;
  }

  /** Remaining lifetime of the cookie in seconds, from the latest response. */
  get maxAge(): number {
    return Number(/Max-Age=(\d+)/.exec(this.lastSetCookie)?.[1]);
  }

  get refreshToken(): string {
    return this.cookie.split('=')[1] ?? '';
  }

  get sessionId(): string {
    const payload = Buffer.from(this.accessToken.split('.')[1] ?? '', 'base64url').toString();
    return (JSON.parse(payload) as { sid: string }).sid;
  }

  async status(): Promise<number> {
    return (await this.send('GET', 'me')).status;
  }
}
