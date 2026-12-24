import { model, Schema, Types } from "mongoose";

export interface LotteryEntry {
	userId: string;
	tickets: number;
}

export interface ILotterySchema {
	_id: Types.ObjectId;
	guildId: string;
	/** Where the first ticket was bought, the result goes there too */
	channelId: string;
	/** The price and the fee stay the same until the draw, even if the settings change */
	ticketPrice: number;
	fee: number;
	drawsAt: Date;
	entries: LotteryEntry[];
	ended: boolean;
	winnerId: string | null;
	prize: number;
}

const entrySchema = new Schema<LotteryEntry>(
	{
		userId: { type: String, required: true },
		tickets: { type: Number, required: true, min: 1 },
	},
	{ _id: false },
);

const lotterySchema = new Schema<ILotterySchema>({
	guildId: { type: String, required: true },
	channelId: { type: String, required: true },
	ticketPrice: { type: Number, required: true },
	fee: { type: Number, required: true },
	drawsAt: { type: Date, required: true },
	entries: { type: [entrySchema], default: [] },
	ended: { type: Boolean, default: false },
	winnerId: { type: String, default: null },
	prize: { type: Number, default: 0 },
});

// A server can only have one lottery at a time
lotterySchema.index({ guildId: 1 }, { unique: true, partialFilterExpression: { ended: false } });
lotterySchema.index({ ended: 1, drawsAt: 1 });

export default model<ILotterySchema>("Lottery", lotterySchema);
