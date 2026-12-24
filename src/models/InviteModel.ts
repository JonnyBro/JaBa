import { model, Schema } from "mongoose";

/** Who invited a member. Deleted when they leave too early to count */
export interface IInviteSchema {
	guildId: string;
	userId: string;
	inviterId: string;
	/** Null when it already counted or never will */
	countsAt: Date | null;
	counted: boolean;
}

const inviteSchema = new Schema<IInviteSchema>({
	guildId: { type: String, required: true },
	userId: { type: String, required: true },
	inviterId: { type: String, required: true },
	countsAt: { type: Date, default: null },
	counted: { type: Boolean, default: false },
});

inviteSchema.index({ guildId: 1, userId: 1 }, { unique: true });
inviteSchema.index({ countsAt: 1 });

export default model<IInviteSchema>("Invite", inviteSchema);
