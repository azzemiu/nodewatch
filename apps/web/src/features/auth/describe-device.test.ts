import { expect, test } from 'vitest';
import { describeDevice, kindOfDevice } from './describe-device';

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const KHTML = 'AppleWebKit/537.36 (KHTML, like Gecko)';

test.each([
  [`${WINDOWS} ${KHTML} Chrome/140.0 Safari/537.36`, 'Chrome on Windows'],
  [`${WINDOWS} ${KHTML} Chrome/140.0 Safari/537.36 Edg/140.0`, 'Edge on Windows'],
  [`${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, 'Safari on Mac'],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox on Linux'],
  [
    `Mozilla/5.0 (Linux; Android 15) ${KHTML} Chrome/140.0 Mobile Safari/537.36`,
    'Chrome on Android',
  ],
  [
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'Safari on iPhone',
  ],
  ['curl/8.0', 'Unknown browser'],
  [null, 'Unknown browser'],
])('%s', (userAgent, text) => {
  expect(describeDevice(userAgent)).toBe(text);
});

test.each([
  [`${WINDOWS} ${KHTML} Chrome/140.0 Safari/537.36`, 'computer'],
  ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'computer'],
  [`Mozilla/5.0 (Linux; Android 15) ${KHTML} Chrome/140.0 Mobile Safari/537.36`, 'phone'],
  [`Mozilla/5.0 (Linux; Android 15) ${KHTML} Chrome/140.0 Safari/537.36`, 'tablet'],
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 'phone'],
  ['Mozilla/5.0 (iPad; CPU OS 12_0 like Mac OS X)', 'tablet'],
  ['curl/8.0', undefined],
  [null, undefined],
])('kind of %s', (userAgent, kind) => {
  expect(kindOfDevice(userAgent)).toBe(kind);
});
