import { checkGoals } from "@/helpers/economy/goal.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "checkGoals",
	task: checkGoals,
	schedule: "* * * * *",
};
