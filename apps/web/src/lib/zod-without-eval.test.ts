import { expect, test, vi } from 'vitest';
import main from '../main.tsx?raw';

test('schemas compile no code, because a strict Content Security Policy forbids it', async () => {
  await import('./zod-without-eval');
  const { z } = await import('zod');
  const compile = vi.spyOn(globalThis, 'Function');
  expect(z.object({ name: z.string() }).parse({ name: 'Sam', other: 1 })).toEqual({ name: 'Sam' });
  expect(compile).not.toHaveBeenCalled();
  // Schemas are created while their modules load.
  expect(main.split('\n')[0]).toBe("import './lib/zod-without-eval';");
});
