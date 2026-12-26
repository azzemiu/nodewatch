import type { Status } from '@/components/shared/status';
import type { ApiState, DatabaseState, SystemCheck } from './check-system';

export interface StatusText {
  /** Selects the icon and the color. The text always says the same in words. */
  status: Status;
  label: string;
  detail: string;
}

const CHECKING: StatusText = {
  status: 'unknown',
  label: 'Checking',
  detail: 'Waiting for the first response',
};

const API: Record<ApiState, StatusText> = {
  available: { status: 'operational', label: 'Available', detail: 'The API responds to requests' },
  unreachable: {
    status: 'critical',
    label: 'Unreachable',
    detail: 'No connection. The API may be stopped, or the network may be down',
  },
  timeout: { status: 'critical', label: 'Timed out', detail: 'The API did not respond in time' },
  unexpected: {
    status: 'critical',
    label: 'Unexpected response',
    detail: 'Something answered, but not as the Nodewatch API should',
  },
};

const DATABASE: Record<DatabaseState, StatusText> = {
  connected: {
    status: 'operational',
    label: 'Connected',
    detail: 'The API can reach the database',
  },
  unavailable: {
    status: 'critical',
    label: 'Unavailable',
    detail: 'The API cannot reach the database',
  },
  unknown: {
    status: 'unknown',
    label: 'Unknown',
    detail: 'Only a working API can report the state of the database',
  },
};

export function describeApi(check: SystemCheck | undefined): StatusText {
  return check ? API[check.api] : CHECKING;
}

export function describeDatabase(check: SystemCheck | undefined): StatusText {
  if (!check) return CHECKING;
  if (check.api === 'available' && check.database === 'unknown') {
    return { ...DATABASE.unknown, detail: 'The API did not give a clear answer' };
  }
  return DATABASE[check.database];
}

export function describeOverall(check: SystemCheck | undefined): StatusText {
  if (!check) {
    return { status: 'unknown', label: 'Checking the system', detail: CHECKING.detail };
  }
  if (check.api !== 'available') {
    return { status: 'critical', label: 'System unavailable', detail: API[check.api].detail };
  }
  if (check.database !== 'connected') {
    return {
      status: 'warning',
      label: 'System degraded',
      detail:
        check.database === 'unavailable'
          ? 'The API works, but its database is unavailable'
          : 'The API works, but the state of its database is unknown',
    };
  }
  return {
    status: 'operational',
    label: 'System operational',
    detail: 'The API and the database are available',
  };
}
