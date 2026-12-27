import { useLayoutEffect } from 'react';
import { config } from './config';

/** Sets the title of the browser tab, together with the page. */
export function usePageTitle(title?: string): void {
  useLayoutEffect(() => {
    document.title = title ? `${title} · ${config.appName}` : config.appName;
  }, [title]);
}
