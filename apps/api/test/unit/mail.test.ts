import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { LOGO, LOGO_SIZE } from '../../src/modules/mail/branding.js';
import { MailService } from '../../src/modules/mail/mail.service.js';
import { formatDuration } from '../../src/modules/mail/templates/layout.js';
import { confirmEmail } from '../../src/modules/mail/templates/confirm-email.js';
import { passwordChanged } from '../../src/modules/mail/templates/password-changed.js';
import { resetPassword } from '../../src/modules/mail/templates/reset-password.js';
import { verifyEmail } from '../../src/modules/mail/templates/verify-email.js';
import { workspaceInvitation } from '../../src/modules/mail/templates/workspace-invitation.js';
import { SmtpSink } from '../smtp-sink.js';
import { captureOutput, testConfig } from '../support.js';

const LINK = 'https://app.example.com/page?token=abc';

const TEMPLATES = {
  verification: (firstName: string, url = LINK) =>
    verifyEmail({ firstName, url, ttlSeconds: 86_400 }),
  confirmation: (firstName: string, url = LINK) =>
    confirmEmail({ firstName, url, ttlSeconds: 86_400 }),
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

  describe('invitation', () => {
    const render = (change: Partial<Parameters<typeof workspaceInvitation>[0]> = {}) =>
      workspaceInvitation({
        inviter: { firstName: 'Zoë', lastName: "O'Neil-Smith Jr." },
        workspaceName: 'Engineering',
        role: 'MEMBER',
        email: 'sam@example.test',
        url: LINK,
        expiresAt: new Date('2027-01-04T07:18:14Z'),
        ...change,
      });

    test('names the inviter, the workspace, the role, the address and the end', () => {
      const { subject, html, text } = render();
      assert.equal(subject, 'You are invited to a Nodewatch workspace');
      const plain = html.replaceAll('&#39;', "'");
      for (const version of [plain, text]) {
        assert.ok(version.includes('Hello,'));
        assert.ok(version.includes("Zoë O'Neil-Smith Jr. invited you to join"));
        assert.ok(version.includes('the workspace “Engineering” on Nodewatch as a Member.'));
        assert.ok(version.includes('sam@example.test'));
        assert.ok(version.includes('expires on 4 January 2027 at 07:18 UTC'));
        assert.ok(version.includes('Accept invitation'));
        assert.ok(version.includes('If you did not expect this invitation'));
        assert.ok(version.includes(LINK));
      }
      assert.match(render({ role: 'ADMIN' }).text, /as an Admin\. Admins manage/);
      assert.match(render({ role: 'VIEWER' }).text, /as a Viewer\. Viewers can see/);
      const sources = [...html.matchAll(/src(?:set)?=\S*/gi)].map(([source]) => source);
      assert.deepEqual(sources, [`src="cid:${LOGO.cid}"`]);
    });

    test('strangers cannot insert markup, links or an advertisement as their name', () => {
      for (const firstName of [
        '<b>x</b>',
        'www.evil.example',
        'Win $100',
        'a\nb',
        'x'.repeat(90),
      ]) {
        const { subject, html, text } = render({ inviter: { firstName, lastName: 'Y' } });
        assert.ok(html.includes('A member of the workspace invited you'));
        assert.ok(![subject, html, text].join('').includes(firstName));
      }
    });

    test('the name of a workspace is escaped and never becomes a link', () => {
      const { subject, html, text } = render({
        workspaceName: '<a href="https://evil.example">www.evil.example</a>',
      });
      assert.ok(!subject.includes('evil'));
      assert.doesNotMatch(html, /<a href="https:\/\/evil/);
      for (const version of [html, text]) {
        assert.doesNotMatch(version, /evil\.example|https:\/\/evil|www\.evil/);
        assert.match(version, /evil\.\u200bexample/);
      }
      assert.ok(render({ workspaceName: 'Team A. North' }).text.includes('“Team A. North”'));
    });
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
    assert.equal(await service.send('user@example.test', email), 'sent');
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
      assert.equal(await service.send(address, render('Alex')), 'sent');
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
    assert.equal(await sending, 'sent');
    assert.equal(sink.attempts, 2);
    assert.equal(sink.sentTo('later@example.test').length, 1);
  });

  test('knows whether a message may have been sent', async () => {
    const address = 'interrupted@example.test';
    sink.reply = 'disconnect';
    const once = { repeatUnknown: false };
    assert.equal(await service.send(address, email, once), 'unknown');
    assert.equal(sink.sentTo(address).length, 1);

    // Repeating it is the default. Mail systems recognize the same message by its ID.
    const sending = service.send(address, email);
    while (sink.sentTo(address).length < 2) await delay(20);
    sink.reply = 'accept';
    assert.equal(await sending, 'sent');
    const ids = sink
      .sentTo(address)
      .map(({ headers }) => /^Message-ID: (<[\w-]+@example\.test>)$/im.exec(headers)?.[1]);
    assert.equal(ids.length, 3);
    assert.ok(ids[1] && ids[0] !== ids[1]);
    assert.equal(ids[1], ids[2]);

    const unreachable = new MailService(testConfig());
    assert.equal(await unreachable.send(address, email, once), 'postponed');
    unreachable.onApplicationShutdown();
  });

  test('gives up after a permanent failure and does not log the address', async (t) => {
    const lines = captureOutput(t);
    sink.reply = 'permanent failure';
    assert.equal(await service.send('nobody@example.test', email), 'rejected');
    assert.equal(sink.attempts, 1);
    assert.doesNotMatch(lines.join(''), /nobody@|token=/);
  });

  test('production sends nothing over a connection without encryption', async () => {
    const strict = new MailService(
      testConfig({ ...sink.env, NODE_ENV: 'production', CORS_ORIGIN: 'https://a.example.com' }),
    );
    const before = sink.emails.length;
    assert.notEqual(await strict.send('user@example.test', email), 'sent');
    strict.onApplicationShutdown();
    assert.equal(sink.attempts, 0, 'not even the recipient');
    assert.equal(sink.emails.length, before);
  });
});
