import type { RepeatStep } from "@/helpers/repeat.js";
import { Schema, model } from "mongoose";

export const MAX_BIO = 500;

export const REMIND_REPEATS = ["daily", "weekly", "monthly"] as const satisfies RepeatStep[];
export type RemindRepeat = (typeof REMIND_REPEATS)[number];

export type UserReminds = {
	message: string;
	createdAt: number;
	sendAt: number;
	/** Link to the message the reminder was made from */
	url?: string | null;
	/** Missing or null in the ones sent once */
	repeat?: RemindRepeat | null;
	/** The very first time, repeats are counted from it */
	startAt?: number | null;
	timeZone?: string;
	/** Null uses the default one */
	language?: string | null;
};

export interface IUserSchema {
	id: string;
	rep: number;
	bio: string | null;
	birthdate: number | null;
	/** Hides the birth year in the profile and the age in the birthday greeting */
	hideAge: boolean;
	registeredAt: number;
	/** Found hidden achievements of the dashboard, see helpers/profile/secrets */
	secrets: string[];
	cooldowns: {
		rep: number;
	};
	reminds: UserReminds[];
}

const remindsSchema = new Schema(
	{
		message: { type: String, required: true },
		createdAt: { type: Number, required: true },
		sendAt: { type: Number, required: true },
		url: { type: String, default: null },
		repeat: { type: String, enum: [...REMIND_REPEATS, null], default: null },
		startAt: { type: Number, default: null },
		timeZone: { type: String, default: "UTC" },
		language: { type: String, default: null },
	},
	{ _id: false },
);

const userSchema = new Schema<IUserSchema>({
	id: { type: String, required: true },
	rep: { type: Number, default: 0 },
	bio: { type: String, default: null },
	birthdate: { type: Number, default: null },
	hideAge: { type: Boolean, default: false },
	registeredAt: { type: Number, default: () => Date.now() },
	secrets: { type: [String], default: [] },
	cooldowns: {
		rep: { type: Number, default: 0 },
	},
	reminds: {
		type: [remindsSchema],
		default: [],
	},
});

userSchema.index({ "reminds.sendAt": 1 });

export default model<IUserSchema>("User", userSchema);
