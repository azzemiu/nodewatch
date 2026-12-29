import { useState } from 'react';
import { useSettled } from '@/lib/use-settled';

/** The limit of the API. */
export const SEARCH_MAX_LENGTH = 100;
const TYPING_PAUSE_MS = 250;

/** What somebody types to find a member, and what the API is asked for. */
export function useMemberSearch() {
  const [text, setText] = useState('');
  // Pasted text can contain signs that nobody sees and the API rejects.
  const entry = text.replace(/\p{Cc}/gu, ' ').trim();
  const isTooLong = [...entry].length > SEARCH_MAX_LENGTH;
  const settled = useSettled(isTooLong ? '' : entry, TYPING_PAUSE_MS);
  // Without a text, there is nothing to wait for.
  return { text, setText, isTooLong, search: entry === '' ? '' : settled };
}
