import { countVoiceMinutes } from "@/helpers/voice/voice-time.js";
import { CronTaskData } from "@/types.js";

export const data: CronTaskData = {
	name: "countVoiceMinutes",
	task: countVoiceMinutes,
	schedule: "* * * * *",
};
