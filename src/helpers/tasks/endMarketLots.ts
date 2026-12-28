import { endLots } from "@/helpers/economy/market.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "endMarketLots",
	task: endLots,
	schedule: "* * * * *",
};
