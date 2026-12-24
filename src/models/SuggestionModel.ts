import { model, Schema, Types } from "mongoose";

export const SUGGESTION_STATUSES = ["open", "considered", "approved", "denied", "done"] as const;
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number];

export interface ISuggestionSchema {
	_id: Types.ObjectId;
	guildId: string;
	/** Counted separately on every server */
	number: number;
	channelId: string;
	messageId: string | null;
	authorId: string;
	text: string;
	/** User id to true for a vote in favor and false for one against */
	votes: Record<string, boolean>;
	status: SuggestionStatus;
	response: string | null;
	respondedBy: string | null;
	createdAt: Date;
}

const suggestionSchema = new Schema<ISuggestionSchema>(
	{
		guildId: { type: String, required: true },
		number: { type: Number, required: true },
		channelId: { type: String, required: true },
		messageId: { type: String, default: null },
		authorId: { type: String, required: true },
		text: { type: String, required: true },
		votes: { type: Schema.Types.Mixed, default: () => ({}) },
		status: { type: String, enum: SUGGESTION_STATUSES, default: "open" },
		response: { type: String, default: null },
		respondedBy: { type: String, default: null },
	},
	{ timestamps: true, minimize: false },
);

suggestionSchema.index({ guildId: 1, number: 1 }, { unique: true });
suggestionSchema.index({ messageId: 1 });

export default model<ISuggestionSchema>("Suggestion", suggestionSchema);
