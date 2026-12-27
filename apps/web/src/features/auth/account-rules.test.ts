import { expect, test } from 'vitest';
import { checkRegistration, countCharacters } from './account-rules';

const VALID = {
  firstName: 'Zoë',
  lastName: 'O’Brien-Ńowak',
  email: 'zoe@example.com',
  password: 'fifteen letters',
  confirmation: 'fifteen letters',
};
const check = (entries: Partial<typeof VALID>) => checkRegistration({ ...VALID, ...entries });
const password = (value: string) => check({ password: value, confirmation: value });

test('names of every script are accepted', () => {
  for (const name of ['李', 'Мария', 'محمد', 'José María', 'X Æ A-12', "D'Arcy", '👩‍💻']) {
    expect(check({ firstName: name, lastName: name }), name).toEqual({});
  }
});

test('names must be there, not too long and without hidden characters', () => {
  expect(check({ firstName: '', lastName: '' })).toEqual({
    firstName: 'Enter your first name.',
    lastName: 'Enter your last name.',
  });
  expect(check({ firstName: 'a'.repeat(100) })).toEqual({});
  expect(check({ firstName: 'a'.repeat(101) }).firstName).toBe('Use up to 100 characters.');
  expect(check({ lastName: 'a\u0007b' }).lastName).toBe('Remove hidden characters.');
});

test('addresses follow the rules of the API', () => {
  expect(check({ email: '' }).email).toBe('Enter your email address.');
  for (const email of ['zoe', 'zoe@example', 'zoe example@example.com', '@example.com']) {
    expect(check({ email }).email, email).toBe('Use the form name@example.com.');
  }
  expect(check({ email: 'zoë@example.com' }).email).toContain('without accents');
  expect(check({ email: `${'a'.repeat(243)}@example.com` }).email).toBe(
    'Use up to 254 characters.',
  );
});

test('a password only needs 15 to 128 characters, whatever they are', () => {
  for (const value of ['a'.repeat(15), ' '.repeat(15), '1'.repeat(128), '🔑'.repeat(15)]) {
    expect(password(value), value).toEqual({});
  }
  expect(password('')).toEqual({
    password: 'Enter a password.',
    confirmation: 'Enter the password again.',
  });
  expect(password('a'.repeat(14)).password).toBe('Use at least 15 characters.');
  expect(password('🔑'.repeat(14)).password).toBe('Use at least 15 characters.');
  expect(password('a'.repeat(129)).password).toBe('Use up to 128 characters.');
});

test('the confirmation is compared exactly', () => {
  expect(check({ confirmation: `${VALID.password} ` }).confirmation).toBe(
    'The passwords do not match.',
  );
});

test('characters are counted like in the API', () => {
  // A letter, an emoji of two units, and a heart with the sign that makes it red.
  expect(['é', '🔑', '❤️'].map(countCharacters)).toEqual([1, 1, 1]);
});
