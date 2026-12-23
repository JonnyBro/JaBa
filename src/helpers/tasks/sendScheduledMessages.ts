import { sendDueMessages } from "@/helpers/scheduled-messages.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "sendScheduledMessages",
	task: sendDueMessages,
	schedule: "* * * * *",
};
