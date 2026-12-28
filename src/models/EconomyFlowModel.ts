import { STATS_TTL_SECONDS } from "@/helpers/stats-days.js";
import { model, Schema } from "mongoose";

export const CREDIT_SOURCES = [
	"work",
	"daily",
	"slots",
	"coinflip",
	"lottery",
	"goal",
	"shop",
	"jobs",
	"pets",
	"fishing",
	"market",
	"role",
	"profile",
	"levels",
	"giveaways",
	"gingerbread",
	"admin",
] as const;
export type CreditSource = (typeof CREDIT_SOURCES)[number];

/** Credits that appeared on a server or left it in a day. Transfers between members don't count */
export interface IEconomyFlowSchema {
	guildId: string;
	/** Midnight in UTC */
	day: Date;
	source: CreditSource;
	earned: number;
	spent: number;
}

const economyFlowSchema = new Schema<IEconomyFlowSchema>(
	{
		guildId: { type: String, required: true },
		day: { type: Date, required: true },
		source: { type: String, enum: CREDIT_SOURCES, required: true },
		earned: { type: Number, default: 0 },
		spent: { type: Number, default: 0 },
	},
	{ versionKey: false },
);

economyFlowSchema.index({ guildId: 1, day: 1, source: 1 }, { unique: true });
economyFlowSchema.index({ day: 1 }, { expireAfterSeconds: STATS_TTL_SECONDS });

export default model<IEconomyFlowSchema>("EconomyFlow", economyFlowSchema);
