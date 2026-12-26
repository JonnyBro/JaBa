/** About 80 years */
const MAX_AGE_MS = 2.523e12;

/** Returns a timestamp, or an error key from economy/birthdate */
export const parseBirthdate = (day: number, month: number, year: number) => {
	const date = new Date(year, month - 1, day);
	// 13:00 is the same day in almost every time zone
	date.setHours(13);

	if (date.getDate() !== day || date.getMonth() !== month - 1 || date.getFullYear() !== year) return "INVALID_DATE";
	if (date.getTime() > Date.now()) return "DATE_TOO_HIGH";
	if (date.getTime() < Date.now() - MAX_AGE_MS) return "DATE_TOO_LOW";

	return date.getTime();
};
