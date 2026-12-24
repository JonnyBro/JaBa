import { drawLotteries } from "@/helpers/economy/lottery.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "drawLotteries",
	task: drawLotteries,
	schedule: "* * * * *",
};
