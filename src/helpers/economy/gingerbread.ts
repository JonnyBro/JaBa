import { claimCooldown, transaction } from "@/helpers/economy/economy.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import useClient from "@/utils/use-client.js";

/** Small on purpose: only the browser sees the catch, so it's easy to fake */
const REWARD = 150;

/** The same dates as in the dashboard, with a day on both sides for other time zones */
const isSeason = () => {
	const now = new Date();
	const [month, day] = [now.getMonth(), now.getDate()];

	return month === 11 || (month === 10 && day === 30) || (month === 0 && day <= 15);
};

/** Reward for the first catch of the gingerbread man in a day, 0 when it was already given */
export const catchGingerbread = async (guildId: string, userId: string, label: string) => {
	if (!isSeason()) return 0;

	const memberData = await useClient().getMemberData(guildId, userId);
	const claimed = await claimCooldown(memberData, "gingerbread", new Date().setHours(24, 0, 0, 0), {
		$inc: { money: REWARD, gingerbreadDays: 1 },
		$push: { transactions: transaction(label, REWARD, "got") },
	});
	if (!claimed) return 0;

	recordCredits(guildId, "gingerbread", REWARD);

	return REWARD;
};
