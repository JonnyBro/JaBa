const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

export const isTimeZone = (value: unknown): value is string => {
	if (typeof value !== "string") return false;

	try {
		new Intl.DateTimeFormat("en-US", { timeZone: value });
		return true;
	} catch {
		return false;
	}
};

const zoneOffset = (time: number, timeZone: string) => {
	const name = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" })
		.formatToParts(time)
		.find(part => part.type === "timeZoneName")!.value;

	// "GMT+03:00", or just "GMT" for zero
	const [, sign, hours, minutes] = name.match(/([+-])(\d+):(\d+)/) ?? [];
	return sign ? Number(`${sign}1`) * (Number(hours) * 60 + Number(minutes)) * MINUTE : 0;
};

const addMonths = (time: number, count: number) => {
	const date = new Date(time);
	const day = date.getUTCDate();

	date.setUTCDate(1);
	date.setUTCMonth(date.getUTCMonth() + count);
	// The 31st becomes the last day of a shorter month
	const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
	date.setUTCDate(Math.min(day, lastDay));

	return date.getTime();
};

const STEPS = {
	daily: { days: 1, add: (time: number, count: number) => time + count * DAY },
	weekly: { days: 7, add: (time: number, count: number) => time + count * 7 * DAY },
	monthly: { days: 31, add: addMonths },
};
export type RepeatStep = keyof typeof STEPS;

/** The first repeat after `now` at the same local time, the ones missed while the bot was off are skipped */
export const nextRepeat = (start: number, repeat: RepeatStep, timeZone: string, now = Date.now()) => {
	const { days, add } = STEPS[repeat];
	const offset = zoneOffset(start, timeZone);

	for (let count = Math.max(Math.floor((now - start) / (days * DAY)) - 1, 1); ; count++) {
		const local = add(start + offset, count);
		const time = local - zoneOffset(local - offset, timeZone);
		if (time > now) return time;
	}
};
