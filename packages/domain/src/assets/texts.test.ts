import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkName, checkText, nameKey } from './texts.js';

test('texts are trimmed and normalized, and an empty one becomes null', () => {
  assert.deepEqual(checkText('  Cafe\u0301 ', { maxLength: 10 }), { value: 'Café' });
  assert.deepEqual(checkText(' \n\t ', { maxLength: 10 }), { value: null });
  assert.deepEqual(checkText('a\r\nb', { maxLength: 10, hasLines: true }), { value: 'a\nb' });
});

test('the length counts characters, as PostgreSQL does', () => {
  assert.deepEqual(checkName('😀'.repeat(5), 5), { value: '😀'.repeat(5) });
  assert.ok(checkName('😀'.repeat(6), 5).problem);
});

test('control characters are refused, and line breaks are possible only in longer texts', () => {
  for (const text of ['a\u0000b', 'a\u0085b', 'a\u2028b', 'a\ud800b', 'a\udc00']) {
    assert.ok(checkText(text, { maxLength: 10 }).problem, JSON.stringify(text));
    assert.ok(checkText(text, { maxLength: 10, hasLines: true }).problem, JSON.stringify(text));
  }
  assert.ok(checkText('a\nb', { maxLength: 10 }).problem);
  assert.ok(checkName('  ', 10).problem);
});

test('a name is visible and does not disguise itself', () => {
  for (const name of ['\u200b', '\u200b\u2060', '\u200e', 'A\u202eB', '\u2067abc']) {
    assert.ok(checkName(name, 10).problem, JSON.stringify(name));
  }
  // Emoji and some scripts need joiners between visible characters.
  for (const name of ['👩\u200d💻', 'می\u200cخواهم', 'شبكة']) {
    assert.deepEqual(checkName(name, 10), { value: name });
  }
});

test('an address with a password is refused, also inside of a text', () => {
  for (const text of ['https://a:b@x.test', 'Use postgres://root:pw@db/x now', 'FTP://a:@x']) {
    assert.ok(checkText(text, { maxLength: 100 }).problem, text);
  }
  for (const text of ['https://x.test/a@b', 'Mail a@b.test: urgent', 'http://x.test:80/?t=a:b@c']) {
    assert.deepEqual(checkText(text, { maxLength: 100 }), { value: text });
  }
});

test('names are the same without regard to case, spaces and compatible forms', () => {
  for (const [a, b] of [
    ['Server Room', 'server  room'],
    ['ＡＢＣ', 'abc'],
    ['CAFÉ', 'cafe\u0301'],
    ['Серверная', 'СЕРВЕРНАЯ'],
  ] as const) {
    assert.equal(nameKey(a), nameKey(b));
  }
  assert.notEqual(nameKey('Rack 1'), nameKey('Rack 11'));
  assert.equal(nameKey(nameKey('İstanbul')), nameKey('İstanbul'));
});
