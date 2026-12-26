import { expect, test } from 'vitest';
import { parseEnv } from './env';

test('defaults suit local development', () => {
  expect(parseEnv({})).toEqual({ apiUrl: 'http://localhost:3000/api/v1', appName: 'Nodewatch' });
});

test('values are cleaned, and other variables are ignored', () => {
  const env = { VITE_API_URL: 'https://api.example.com/v1/', VITE_APP_NAME: ' Ops ', MODE: 'x' };
  expect(parseEnv(env)).toEqual({ apiUrl: 'https://api.example.com/v1', appName: 'Ops' });
});

test.each([
  ['VITE_API_URL', ''],
  ['VITE_API_URL', 'localhost:3000'],
  ['VITE_API_URL', '/api/v1'],
  ['VITE_API_URL', 'javascript:alert(1)'],
  ['VITE_API_URL', 'https://api.example.com?x=1'],
  ['VITE_APP_NAME', '  '],
  ['VITE_APP_NAME', 'x'.repeat(41)],
])('%s rejects "%s"', (name, value) => {
  expect(() => parseEnv({ [name]: value })).toThrow(`Invalid configuration: ${name} must`);
});
