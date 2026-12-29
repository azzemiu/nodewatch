const day = new Intl.DateTimeFormat('en', { dateStyle: 'long' });
const moment = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeStyle: 'short' });

/** In the time zone of the reader. */
export const formatDay = (timestamp: string): string => day.format(new Date(timestamp));

/** For a deadline, where the hour matters. */
export const formatMoment = (timestamp: string): string => moment.format(new Date(timestamp));

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long until then, rounded down so that it never promises too much. Only a help for the
 * reader, because the clock of the computer can be wrong. The API decides.
 */
export function describeTimeLeft(until: string, now = Date.now()): string {
  const days = Math.floor((Date.parse(until) - now) / DAY_MS);
  if (days < 1) return 'less than a day left';
  return days === 1 ? '1 day left' : `${days} days left`;
}
