import { permissionsOf } from '@nodewatch/domain';
import { expect, test } from 'vitest';
import { PERMISSION_GROUPS } from './permission-texts';

const rows = PERMISSION_GROUPS.flatMap((group) => group.rows);

test('every permission of the domain has a text, and no other', () => {
  const described = new Set(rows.map(({ permission }) => permission));
  expect([...described].toSorted()).toEqual([...permissionsOf('OWNER')].toSorted());
});

test('no text appears twice', () => {
  expect(new Set(rows.map(({ text }) => text)).size).toBe(rows.length);
});
