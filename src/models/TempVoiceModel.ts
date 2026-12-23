import { OverwriteType } from "discord.js";
import { model, Schema } from "mongoose";

export interface BaseOverwrite {
	id: string;
	type: OverwriteType;
	/** Bitfields as strings, they don't fit into a number */
	allow: string;
	deny: string;
}

export interface ITempVoiceSchema {
	guildId: string;
	channelId: string;
	/** The creator channel this one came from */
	hubId: string;
	ownerId: string;
	/** The message with the buttons */
	messageId: string | null;
	locked: boolean;
	hidden: boolean;
	allowed: string[];
	blocked: string[];
	/** Permissions copied from the creator channel, the owner's changes go on top of them */
	base: BaseOverwrite[];
}

const baseOverwriteSchema = new Schema<BaseOverwrite>(
	{
		id: { type: String, required: true },
		type: { type: Number, required: true },
		allow: { type: String, required: true },
		deny: { type: String, required: true },
	},
	{ _id: false },
);

const tempVoiceSchema = new Schema<ITempVoiceSchema>({
	guildId: { type: String, required: true },
	channelId: { type: String, required: true, unique: true },
	hubId: { type: String, required: true },
	ownerId: { type: String, required: true },
	messageId: { type: String, default: null },
	locked: { type: Boolean, default: false },
	hidden: { type: Boolean, default: false },
	allowed: { type: [String], default: [] },
	blocked: { type: [String], default: [] },
	base: { type: [baseOverwriteSchema], default: [] },
});

tempVoiceSchema.index({ guildId: 1, ownerId: 1 });

export default model<ITempVoiceSchema>("TempVoice", tempVoiceSchema);
