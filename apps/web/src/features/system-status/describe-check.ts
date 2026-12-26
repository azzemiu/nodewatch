import type { ApiState, DatabaseState, SystemCheck } from './check-system';

/** Selects the icon and the color. The text always says the same in words. */
export type Tone = 'success' | 'warning' | 'destructive' | 'neutral';

export interface StatusText {
  tone: Tone;
  label: string;
  detail: string;
}

const CHECKING: StatusText = {
  tone: 'neutral',
  label: 'Checking',
  detail: 'Waiting for the first response',
};

const API: Record<ApiState, StatusText> = {
  available: { tone: 'success', label: 'Available', detail: 'The API responds to requests' },
  unreachable: {
    tone: 'destructive',
    label: 'Unreachable',
    detail: 'No connection. The API may be stopped, or the network may be down',
  },
  timeout: { tone: 'destructive', label: 'Timed out', detail: 'The API did not respond in time' },
  unexpected: {
    tone: 'destructive',
    label: 'Unexpected response',
    detail: 'Something answered, but not as the Nodewatch API should',
  },
};

const DATABASE: Record<DatabaseState, StatusText> = {
  connected: { tone: 'success', label: 'Connected', detail: 'The API can reach the database' },
  unavailable: {
    tone: 'destructive',
    label: 'Unavailable',
    detail: 'The API cannot reach the database',
  },
  unknown: {
    tone: 'neutral',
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
    return { tone: 'neutral', label: 'Checking the system', detail: CHECKING.detail };
  }
  if (check.api !== 'available') {
    return { tone: 'destructive', label: 'System unavailable', detail: API[check.api].detail };
  }
  if (check.database !== 'connected') {
    return {
      tone: 'warning',
      label: 'System degraded',
      detail:
        check.database === 'unavailable'
          ? 'The API works, but its database is unavailable'
          : 'The API works, but the state of its database is unknown',
    };
  }
  return {
    tone: 'success',
    label: 'System operational',
    detail: 'The API and the database are available',
  };
}
