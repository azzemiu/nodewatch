import type { CheckMark } from '@/components/shared/check-strip';
import type { Status } from '@/components/shared/status';

/*
 * Sample content for the showcase. None of it is measured. The addresses and domains are
 * reserved for documentation.
 */

interface SampleHost {
  name: string;
  address: string;
  location: string;
  status: Status;
}

export const SAMPLE_HOSTS: SampleHost[] = [
  { name: 'web-01.example.com', address: '192.0.2.10', location: 'Room A', status: 'operational' },
  { name: 'db-01.example.com', address: '192.0.2.20', location: 'Room A', status: 'warning' },
  { name: 'backup-01.example.com', address: '192.0.2.30', location: 'Room B', status: 'critical' },
  { name: 'switch-02.example.com', address: '198.51.100.2', location: 'Room B', status: 'unknown' },
];

export const SAMPLE_LOG = `2026-01-01T08:00:00Z sample line one
2026-01-01T08:00:01Z sample line two
2026-01-01T08:00:02Z a long sample line that scrolls within its own box and not with the page`;

export const SAMPLE_CHECKS: readonly CheckMark[] = Array.from({ length: 24 }, (_, index) => ({
  id: String(index),
  outcome: index < 4 ? 'missing' : index >= 14 && index < 17 ? 'failure' : 'success',
}));
