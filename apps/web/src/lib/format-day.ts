const day = new Intl.DateTimeFormat('en', { dateStyle: 'long' });

/** In the time zone of the reader. */
export const formatDay = (timestamp: string): string => day.format(new Date(timestamp));
