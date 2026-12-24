import { model, Schema, Types } from "mongoose";

export interface GoalEntry {
	userId: string;
	amount: number;
}

export interface GoalReward {
	/** Extra percent of /work and /daily for everyone on the server, 0 is no bonus */
	percent: number;
	/** How long the bonus lasts */
	days: number;
	/** Given to everyone who chipped in */
	roleId: string | null;
	/** Something the admins do themselves */
	text: string | null;
}

/** Credits the whole server saves up for together */
export interface IGoalSchema {
	_id: Types.ObjectId;
	guildId: string;
	/** Where the bot posts the news about the goal */
	channelId: string;
	title: string;
	target: number;
	/** How much of the target one member can give, in percent, 100 is no limit */
	share: number;
	reward: GoalReward;
	/** Null has no deadline */
	endsAt: Date | null;
	collected: number;
	entries: GoalEntry[];
	/** Goals that failed or got cancelled are deleted, so an ended one was reached */
	ended: boolean;
	bonusUntil: Date | null;
}

const entrySchema = new Schema<GoalEntry>(
	{
		userId: { type: String, required: true },
		amount: { type: Number, required: true, min: 1 },
	},
	{ _id: false },
);

const rewardSchema = new Schema<GoalReward>(
	{
		percent: { type: Number, default: 0 },
		days: { type: Number, default: 0 },
		roleId: { type: String, default: null },
		text: { type: String, default: null },
	},
	{ _id: false },
);

const goalSchema = new Schema<IGoalSchema>({
	guildId: { type: String, required: true },
	channelId: { type: String, required: true },
	title: { type: String, required: true },
	target: { type: Number, required: true },
	share: { type: Number, default: 100 },
	reward: { type: rewardSchema, default: () => ({}) },
	endsAt: { type: Date, default: null },
	collected: { type: Number, default: 0 },
	entries: { type: [entrySchema], default: [] },
	ended: { type: Boolean, default: false },
	bonusUntil: { type: Date, default: null },
});

// A server can only have one goal at a time
goalSchema.index({ guildId: 1 }, { unique: true, partialFilterExpression: { ended: false } });
goalSchema.index({ guildId: 1, bonusUntil: 1 });

export default model<IGoalSchema>("Goal", goalSchema);
