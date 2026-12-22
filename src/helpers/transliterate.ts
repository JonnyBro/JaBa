const LETTERS: Record<string, string> = {
	а: "a",
	б: "b",
	в: "v",
	г: "g",
	ґ: "g",
	д: "d",
	е: "e",
	ё: "e",
	є: "ye",
	ж: "zh",
	з: "z",
	и: "i",
	і: "i",
	ї: "yi",
	й: "y",
	к: "k",
	л: "l",
	м: "m",
	н: "n",
	о: "o",
	п: "p",
	р: "r",
	с: "s",
	т: "t",
	у: "u",
	ф: "f",
	х: "kh",
	ц: "ts",
	ч: "ch",
	ш: "sh",
	щ: "shch",
	ъ: "",
	ы: "y",
	ь: "",
	э: "e",
	ю: "yu",
	я: "ya",
};

/** Cyrillic to Latin, accents are dropped from Latin letters too */
export const transliterate = (text: string) =>
	text
		// macOS stores "й" and "ё" as two characters
		.normalize("NFC")
		.replace(/[\u0400-\u04ff]/g, char => {
			const lower = char.toLowerCase();
			const latin = LETTERS[lower];
			if (latin === undefined || char === lower) return latin ?? char;

			return latin.charAt(0).toUpperCase() + latin.slice(1);
		})
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "");
