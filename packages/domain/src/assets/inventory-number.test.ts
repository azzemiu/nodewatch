import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  checkExternalInventoryNumber,
  externalInventoryKey,
  formatInventoryNumber,
  parseInventoryNumber,
} from './inventory-number.js';

test('a number can be read in every usual form', () => {
  assert.equal(formatInventoryNumber(142), 'A-142');
  for (const text of ['A-142', 'a-142', 'A142', '142', ' A-00142 ']) {
    assert.equal(parseInventoryNumber(text), 142, text);
  }
  assert.equal(parseInventoryNumber('A-2147483647'), 2_147_483_647);
});

test('other texts are no numbers', () => {
  for (const text of ['', 'A-', 'A-0', '0', '-1', '1.5', 'B-1', 'A--1', '2147483648', '1e3', '٣']) {
    assert.equal(parseInventoryNumber(text), null, text);
  }
});

test('an external number stays as it is written, with its zeros and separators', () => {
  for (const number of [
    ...['000123', 'INV-001', 'IT/2024/0042', 'A.B_C:12#3', '(01) 0 9506', '-7', '=1+1'],
    ...['Инв. № 15', '資産-0042', '٠٠٧', 'x'.repeat(100), '😀'.repeat(100)],
  ]) {
    assert.equal(checkExternalInventoryNumber(`  ${number}\u00a0`).value?.number, number);
  }
  for (const nothing of ['', '  ', '\t\n']) {
    assert.deepEqual(checkExternalInventoryNumber(nothing), { value: null });
  }
});

test('an external number has no control or invisible characters, and a limited length', () => {
  for (const text of [
    ...['x'.repeat(101), 'a\tb', 'a\nb', 'a\u0000b', 'a\ud800'],
    ...['a\u200bb', '\u200e123', 'a\u00adb', 'a\ufeffb', 'https://a:b@x.test'],
  ]) {
    assert.ok(checkExternalInventoryNumber(text).problem, JSON.stringify(text));
  }
});

test('external numbers are the same without regard to case, widths, spaces and dashes', () => {
  const key = (text: string) => checkExternalInventoryNumber(text).value?.key;
  for (const [a, b] of [
    ['INV-001', 'inv-001'],
    ['INV-001', 'INV\u2013001'],
    ['INV-001', 'INV\u2212001'],
    ['ＩＮＶ－００１', 'INV-001'],
    ['INV  001', 'inv\u00a0001'],
    ['ИНВ-7', 'инв-7'],
  ] as const) {
    assert.equal(key(a), key(b), `${a} and ${b}`);
    assert.equal(externalInventoryKey(key(a) ?? ''), key(a), 'a key is its own key');
  }
  // Nobody but the organization knows whether these mean the same.
  const different = ['1', '01', '001', 'INV-001', 'INV001', 'INV 001', 'INV/001', 'INV_001'];
  assert.equal(new Set(different.map(key)).size, different.length);
});
