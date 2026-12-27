/**
 * Opening the address of the current page again, from the address bar or a bookmark, is no
 * reload, but Edge, Chrome and Safari keep the state of the history entry. The visitor expects a
 * fresh page then, not the result of an earlier form. Call this before the router starts.
 */
export function forgetStateOfRepeatedAddress(): void {
  const [navigation] = performance.getEntriesByType('navigation');
  // Reloading and going back keep the state on purpose.
  const isOpened = (navigation as PerformanceNavigationTiming | undefined)?.type === 'navigate';
  if (isOpened && window.history.state !== null) window.history.replaceState(null, '');
}
