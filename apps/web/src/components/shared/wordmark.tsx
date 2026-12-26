import { config } from '@/lib/config';

export function Wordmark() {
  return <span className="text-lg font-bold tracking-tight">{config.appName}</span>;
}
