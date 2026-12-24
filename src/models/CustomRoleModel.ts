import { model, Schema } from "mongoose";

/** A role with its own name and color that a member bought for credits */
export interface ICustomRoleSchema {
	guildId: string;
	userId: string;
	roleId: string;
	expiresAt: Date;
}

const customRoleSchema = new Schema<ICustomRoleSchema>({
	guildId: { type: String, required: true },
	userId: { type: String, required: true },
	roleId: { type: String, required: true },
	expiresAt: { type: Date, required: true },
});

customRoleSchema.index({ guildId: 1, userId: 1 }, { unique: true });
customRoleSchema.index({ expiresAt: 1 });

export default model<ICustomRoleSchema>("CustomRole", customRoleSchema);
