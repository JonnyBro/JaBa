/** Stats are kept per day in UTC and deleted when they get older than this */
export const MAX_STATS_DAYS = 90;
export const STATS_TTL_SECONDS = (MAX_STATS_DAYS + 1) * 24 * 60 * 60;

const DEFAULT_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export const today = () => Math.floor(Date.now() / DAY) * DAY;

/** Starts of the last days, today is the last one. Takes the `days` query parameter as it came */
export const lastDays = (days: unknown) => {
	const requested = Math.floor(Number(days)) || DEFAULT_DAYS;
	const count = Math.min(Math.max(requested, 1), MAX_STATS_DAYS);
	const since = today() - (count - 1) * DAY;

	return Array.from({ length: count }, (_, i) => since + i * DAY);
};
