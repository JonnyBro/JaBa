import { countInvites } from "@/helpers/community/invites.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "countInvites",
	task: countInvites,
	schedule: "*/10 * * * *",
};
