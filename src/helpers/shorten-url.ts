import logger from "@/helpers/logger.js";
import useClient from "@/utils/use-client.js";

const REQUEST_TIMEOUT = 10_000;

/** Returns the short link, or an error key from general/shorturl */
export const shortenUrl = async (destination: string) => {
	const { configService } = useClient();
	const shortenerUrl = configService.get<string>("URL_SHORTENER_URL");
	const shortenerKey = configService.get<string>("URL_SHORTENER_KEY");
	if (!shortenerUrl || !shortenerKey) return { error: "NO_API" };

	try {
		const res = await fetch(shortenerUrl, {
			method: "POST",
			headers: {
				Authorization: shortenerKey,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({ destination }),
			signal: AbortSignal.timeout(REQUEST_TIMEOUT),
		});
		if (!res.ok) throw new Error(`HTTP ${res.status}`);

		const { url } = (await res.json()) as { url?: unknown };
		if (typeof url !== "string") throw new Error("No link in the response");

		return { url };
	} catch (error) {
		logger.warn("[ShortURL] Can't shorten a link:", error);

		return { error: "FAILED" };
	}
};
