import { DashboardMessage } from "@/helpers/messages/dashboard-messages.js";
import { model, Schema, Types } from "mongoose";

export const REPEATS = ["daily", "weekly"] as const;
export type Repeat = (typeof REPEATS)[number];

export interface IScheduledMessageSchema {
	_id: Types.ObjectId;
	guildId: string;
	channelId: string;
	/** Who saved it last, the message is sent with their right to ping everyone */
	author: { id: string; name: string; avatar: string | null };
	message: DashboardMessage;
	files: { key: string; name: string; size: number; data: Buffer }[];
	sendAt: Date;
	repeat: Repeat | null;
	/** Repeated messages keep the local time when the clocks change */
	timeZone: string;
	/** A failed message stays in the list until someone reschedules or deletes it */
	failed: boolean;
	error: string | null;
}

const scheduledMessageSchema = new Schema<IScheduledMessageSchema>({
	guildId: { type: String, required: true },
	channelId: { type: String, required: true },
	author: {
		id: { type: String, required: true },
		name: { type: String, required: true },
		avatar: { type: String, default: null },
	},
	message: { type: Schema.Types.Mixed, required: true },
	files: [
		{
			_id: false,
			key: { type: String, required: true },
			name: { type: String, required: true },
			size: { type: Number, required: true },
			data: { type: Buffer, required: true },
		},
	],
	sendAt: { type: Date, required: true },
	repeat: { type: String, enum: [...REPEATS, null], default: null },
	timeZone: { type: String, default: "UTC" },
	failed: { type: Boolean, default: false },
	error: { type: String, default: null },
});

scheduledMessageSchema.index({ failed: 1, sendAt: 1 });
scheduledMessageSchema.index({ guildId: 1, sendAt: 1 });

export default model<IScheduledMessageSchema>("ScheduledMessage", scheduledMessageSchema);
