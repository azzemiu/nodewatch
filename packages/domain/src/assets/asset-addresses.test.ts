import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressKind, AssetAddress } from '@nodewatch/shared';
import { checkAddress, checkAddresses } from './asset-addresses.js';

const VALID: [AddressKind, string, string][] = [
  ['IP', ' 10.0.0.12 ', '10.0.0.12'],
  ['IP', '2001:DB8:0:0:0:0:0:1', '2001:db8::1'],
  ['IP', '2001:db8:0:1:1:1:1:1', '2001:db8:0:1:1:1:1:1'],
  ['IP', '::', '::'],
  ['IP', '::1', '::1'],
  ['IP', '::ffff:192.0.2.1', '::ffff:192.0.2.1'],
  ['IP', '::ffff:c000:0201', '::ffff:192.0.2.1'],
  ['IP', '::ffff:0:0', '::ffff:0.0.0.0'],
  ['IP', '::ffff:ffff', '::255.255.255.255'],
  ['IP', '::1:2', '::0.1.0.2'],
  ['IP', '::ffff', '::ffff'],
  ['IP', '::ffff:0:1:2', '::ffff:0:1:2'],
  ['MAC', '08-00-2B-01-02-03', '08:00:2b:01:02:03'],
  ['MAC', '0800.2b01.0203', '08:00:2b:01:02:03'],
  ['MAC', '08002B010203', '08:00:2b:01:02:03'],
  ['HOSTNAME', 'Server.Example.COM.', 'server.example.com'],
  ['HOSTNAME', 'srv_01', 'srv_01'],
  ['HOSTNAME', 'bücher.example', 'xn--bcher-kva.example'],
  ['URL', 'HTTPS://Example.com', 'https://example.com/'],
  ['URL', 'http://example.com:80/a b'.replace(' ', '%20'), 'http://example.com/a%20b'],
  ['URL', 'https://example.com:8443/a@b?x=1#y', 'https://example.com:8443/a@b?x=1#y'],
  ['URL', 'http://[2001:DB8::1]:8080/', 'http://[2001:db8::1]:8080/'],
];
for (const [kind, input, stored] of VALID) {
  test(`${kind} ${input} is stored as ${stored}`, () => {
    assert.deepEqual(checkAddress(kind, input), { value: stored });
    assert.deepEqual(checkAddress(kind, stored), { value: stored }, 'stays the same');
  });
}

const INVALID: [AddressKind, string][] = [
  ...['', '10.0.0', '10.0.0.256', '010.0.0.1', '10.0.0.1/24', '0x7f.1', '1.2.3.4.5', '١.٢.٣.٤'].map(
    (text): [AddressKind, string] => ['IP', text],
  ),
  ...['2001:db8::1/64', 'fe80::1%eth0', ':::', '1::2::3', '[::1]', '::1]/x', 'g::1'].map(
    (text): [AddressKind, string] => ['IP', text],
  ),
  ...['08:00:2b:01:02', '08:00-2b:01:02:03', '08:00:2b:01:02:0g', '08:00:2b:01:02:03:04:05'].map(
    (text): [AddressKind, string] => ['MAC', text],
  ),
  ...['', 'a b', '10.0.0.1', '1', 'a..b', '-a.test', 'a.test/x', 'a:80', 'u@a', 'x'.repeat(64)].map(
    (text): [AddressKind, string] => ['HOSTNAME', text],
  ),
  ['HOSTNAME', Array(50).fill('abcdef').join('.')],
  ...['example.com', 'ftp://a.test', 'javascript:alert(1)', 'file:///etc/passwd', 'http://'].map(
    (text): [AddressKind, string] => ['URL', text],
  ),
  ...['https://u@a.test', 'https://u:p@a.test', 'https://@a.test', 'https://a.test/ x'].map(
    (text): [AddressKind, string] => ['URL', text],
  ),
  ['URL', `https://a.test/${'x'.repeat(2000)}`],
];
for (const [kind, input] of INVALID) {
  test(`${kind} refuses "${input.slice(0, 40)}"`, () => {
    assert.ok(checkAddress(kind, input).problem);
  });
}

const address = (value: string, changes: Partial<AssetAddress> = {}): AssetAddress => ({
  kind: 'IP',
  value,
  port: null,
  label: null,
  ...changes,
});

test('a list keeps its order, and one address can have several ports', () => {
  const list = [
    address('10.0.0.2', { label: ' Management ' }),
    address('10.0.0.1', { port: 22 }),
    address('10.0.0.1', { port: 443 }),
    address('10.0.0.1'),
  ];
  const { addresses, errors } = checkAddresses(list);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    addresses.map(({ value, port, label }) => [value, port, label]),
    [
      ['10.0.0.2', null, 'Management'],
      ['10.0.0.1', 22, null],
      ['10.0.0.1', 443, null],
      ['10.0.0.1', null, null],
    ],
  );
});

test('every problem of a list names its place', () => {
  const { errors } = checkAddresses([
    address('2001:db8::1'),
    address('2001:DB8:0::1'),
    address('nothing', { port: 0 }),
    address('https://a.test', { kind: 'URL', port: 80, label: 'x'.repeat(61) }),
  ]);
  assert.deepEqual(
    errors.map(({ field }) => field),
    [
      'addresses.1.value',
      'addresses.2.value',
      'addresses.2.port',
      'addresses.3.label',
      'addresses.3.port',
    ],
  );
});

test('a list has 20 addresses at most', () => {
  const list = Array.from({ length: 21 }, (_, index) => address(`10.0.0.${index}`));
  assert.equal(checkAddresses(list.slice(1)).errors.length, 0);
  assert.equal(checkAddresses(list).errors[0]?.field, 'addresses');
});
