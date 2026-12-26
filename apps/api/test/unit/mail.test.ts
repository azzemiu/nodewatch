import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { LOGO, LOGO_SIZE } from '../../src/modules/mail/branding.js';
import { MailService } from '../../src/modules/mail/mail.service.js';
import { formatDuration } from '../../src/modules/mail/templates/layout.js';
import { passwordChanged } from '../../src/modules/mail/templates/password-changed.js';
import { resetPassword } from '../../src/modules/mail/templates/reset-password.js';
import { verifyEmail } from '../../src/modules/mail/templates/verify-email.js';
import { SmtpSink } from '../smtp-sink.js';
import { captureOutput, testConfig } from '../support.js';

const LINK = 'https://app.example.com/page?token=abc';

const TEMPLATES = {
  verification: (firstName: string, url = LINK) =>
    verifyEmail({ firstName, url, ttlSeconds: 86_400 }),
  reset: (firstName: string, url = LINK) => resetPassword({ firstName, url, ttlSeconds: 1800 }),
  change: (firstName: string, url = LINK) =>
    passwordChanged({ firstName, url, changedAt: new Date('2026-01-02T03:04:05Z') }),
};

describe('email templates', () => {
  for (const [name, render] of Object.entries(TEMPLATES)) {
    test(`${name}: both versions are complete and load only the attached logo`, () => {
      const { subject, html, text } = render('Zoë');
      assert.match(subject, /Nodewatch/);
      for (const version of [html, text]) {
        assert.ok(version.includes('Hello Zoë,'));
        assert.ok(version.includes(LINK));
        assert.match(version, /If you did not/);
        assert.doesNotMatch(version, /undefined|\[object/);
      }
      assert.match(html, /max-width:600px/);
      const images = html.match(/<img[^>]*>/g) ?? [];
      assert.equal(images.length, 1);
      assert.match(images[0] ?? '', /alt="Nodewatch"/);
      const sources = [...html.matchAll(/src(?:set)?=\S*/gi)].map(([source]) => source);
      assert.deepEqual(sources, [`src="cid:${LOGO.cid}"`]);
      assert.doesNotMatch(html, /<(script|link|iframe|form)|url\(|@import|background=|data:/i);
      assert.doesNotMatch(text, /cid:/);
      const links = [...html.matchAll(/https?:\/\/[^"<\s]+/g)].map(([link]) => link);
      assert.deepEqual(new Set(links), new Set([LINK]));
      assert.doesNotMatch(text, /<[a-z]/i);
    });

    test(`${name}: names cannot insert markup, links or lines`, () => {
      const names = ['<b>x</b>', '"><script>', 'https://evil.example', 'www.evil.example', 'a\nb'];
      for (const firstName of names) {
        const { subject, html, text } = render(firstName);
        assert.ok(html.includes('Hello,') && text.includes('Hello,'));
        assert.ok(![subject, html, text].join('').includes(firstName));
      }
    });
  }

  test('inserted values are escaped', () => {
    const { html } = TEMPLATES.reset("O'Neil", 'https://app.example.com/?a="><i>&b');
    assert.ok(html.includes('Hello O&#39;Neil,'));
    assert.ok(html.includes('?a=&quot;&gt;&lt;i&gt;&amp;b'));
    assert.ok(!html.includes('"><i>'));
  });

  test('the logo keeps its proportions and is small', () => {
    // Width and height are at a fixed place in PNG files.
    const [width, height] = [LOGO.content.readUInt32BE(16), LOGO.content.readUInt32BE(20)];
    assert.equal(LOGO.content.toString('latin1', 1, 4), 'PNG');
    assert.equal(width / height, 1120 / 184);
    assert.equal(LOGO_SIZE.width / LOGO_SIZE.height, 1120 / 184);
    assert.ok(LOGO.content.length < 30_000);
  });

  test('lifetimes are readable', () => {
    assert.equal(formatDuration(86_400), '24 hours');
    assert.equal(formatDuration(3600), '1 hour');
    assert.equal(formatDuration(1800), '30 minutes');
  });
});

describe('mail delivery', () => {
  let sink: SmtpSink;
  let service: MailService;
  const email = TEMPLATES.reset('Alex');

  before(async () => {
    sink = await SmtpSink.start();
    service = new MailService(testConfig({ ...sink.env, MAIL_FROM: 'Nodewatch <a@example.test>' }));
  });
  beforeEach(() => {
    sink.reply = 'accept';
    sink.attempts = 0;
  });
  after(async () => {
    service.onApplicationShutdown();
    await sink.stop();
  });

  test('sends HTML and plain text', async () => {
    assert.equal(await service.send('user@example.test', email), true);
    const [received] = sink.sentTo('user@example.test');
    assert.equal(received?.subject, email.subject);
    assert.match(received?.headers ?? '', /^From: Nodewatch <a@example\.test>/m);
    assert.match(received?.headers ?? '', /^Auto-Submitted: auto-generated/m);
    assert.ok(received?.html.includes(LINK));
    assert.ok(received?.text.includes(LINK));
  });

  for (const [name, render] of Object.entries(TEMPLATES)) {
    test(`${name}: contains the logo that the HTML refers to, and no other file`, async () => {
      const address = `${name}@example.test`;
      assert.equal(await service.send(address, render('Alex')), true);
      const [received] = sink.sentTo(address);
      assert.equal(received?.attachments.length, 1);
      const [{ headers, content } = assert.fail()] = received.attachments;
      const cid = /src="cid:([^"]+)"/.exec(received.html)?.[1];
      assert.ok(cid && headers.includes(`Content-ID: <${cid}>`), headers);
      assert.match(headers, /^Content-Type: image\/png/m);
      assert.match(headers, /^Content-Disposition: inline/m);
      assert.deepEqual(content, LOGO.content);
    });
  }

  test('repeats the attempt after a temporary failure', async () => {
    sink.reply = 'temporary failure';
    const sending = service.send('later@example.test', email);
    while (sink.attempts === 0) await delay(20);
    sink.reply = 'accept';
    assert.equal(await sending, true);
    assert.equal(sink.attempts, 2);
    assert.equal(sink.sentTo('later@example.test').length, 1);
  });

  test('gives up after a permanent failure and does not log the address', async (t) => {
    const lines = captureOutput(t);
    sink.reply = 'permanent failure';
    assert.equal(await service.send('nobody@example.test', email), false);
    assert.equal(sink.attempts, 1);
    assert.doesNotMatch(lines.join(''), /nobody@|token=/);
  });

  test('production sends nothing over a connection without encryption', async () => {
    const strict = new MailService(
      testConfig({ ...sink.env, NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example.com' }),
    );
    const before = sink.emails.length;
    assert.equal(await strict.send('user@example.test', email), false);
    strict.onApplicationShutdown();
    assert.equal(sink.attempts, 0, 'not even the recipient');
    assert.equal(sink.emails.length, before);
  });
});
