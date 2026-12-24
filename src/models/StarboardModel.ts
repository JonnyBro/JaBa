import { model, Schema } from "mongoose";

export interface IStarboardSchema {
	guildId: string;
	messageId: string;
	/** The copy in the starboard channel */
	postChannelId: string;
	postId: string;
}

const starboardSchema = new Schema<IStarboardSchema>({
	guildId: { type: String, required: true },
	messageId: { type: String, required: true, unique: true },
	postChannelId: { type: String, required: true },
	postId: { type: String, required: true },
});

export default model<IStarboardSchema>("Starboard", starboardSchema);
