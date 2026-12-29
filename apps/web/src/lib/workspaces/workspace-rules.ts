/*
 * The rules of the API for names of workspaces (`apps/api/src/modules/workspaces/workspace.dto.ts`).
 * They help early. The API decides.
 */

const NAME_MAX_LENGTH = 60;

/** Equal names are stored the same way, whatever keyboard or system they come from. */
export const normalizeWorkspaceName = (name: string): string => name.normalize('NFC').trim();

/** The name must already be normalized. */
export function checkWorkspaceName(name: string): string | undefined {
  if (!/[\p{L}\p{N}\p{P}\p{S}]/u.test(name)) return 'Enter a name for the workspace.';
  // Counts like the API, where an emoji can be one character.
  if ([...name].length > NAME_MAX_LENGTH) return `Use up to ${NAME_MAX_LENGTH} characters.`;
  return /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(name)
    ? 'Remove hidden characters.'
    : undefined;
}
