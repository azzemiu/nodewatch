import { useEffect } from 'react';
import { config } from './config';

/** Sets the title of the browser tab. */
export function usePageTitle(title?: string): void {
  useEffect(() => {
    document.title = title ? `${title} · ${config.appName}` : config.appName;
  }, [title]);
}
