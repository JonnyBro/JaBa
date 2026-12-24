import { expireCustomRoles } from "@/helpers/economy/custom-role.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "expireCustomRoles",
	task: expireCustomRoles,
	schedule: "* * * * *",
};
