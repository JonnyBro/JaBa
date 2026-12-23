import { STATS_TTL_SECONDS } from "@/helpers/stats-days.js";
import { model, Schema } from "mongoose";

export const ACTIVITY_KINDS = ["message", "join", "leave", "voice"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export interface IActivitySchema {
	guildId: string;
	/** Midnight in UTC */
	day: Date;
	kind: ActivityKind;
	/** Only for messages, threads count towards their channel */
	channelId: string | null;
	/** Minutes of all members together for "voice" */
	count: number;
}

const activitySchema = new Schema<IActivitySchema>(
	{
		guildId: { type: String, required: true },
		day: { type: Date, required: true },
		kind: { type: String, enum: ACTIVITY_KINDS, required: true },
		channelId: { type: String, default: null },
		count: { type: Number, default: 0 },
	},
	{ versionKey: false },
);

activitySchema.index({ guildId: 1, day: 1, kind: 1, channelId: 1 }, { unique: true });
activitySchema.index({ day: 1 }, { expireAfterSeconds: STATS_TTL_SECONDS });

export default model<IActivitySchema>("Activity", activitySchema);
