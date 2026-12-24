import { transaction, updateMember } from "@/helpers/economy/economy.js";
import { randomNum } from "@/helpers/functions.js";
import { IMemberSchema } from "@/models/MemberModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { Types } from "mongoose";

type Job = {
	emoji: string;
	price: number;
	level: number;
	pay: [min: number, max: number];
	/** How many shift messages the locales have */
	shifts: number;
};

/** The first one is free and doesn't take a fee, everyone starts with it */
export const JOBS = {
	none: { emoji: "🧹", price: 0, level: 0, pay: [100, 300], shifts: 8 },
	courier: { emoji: "🚲", price: 3000, level: 0, pay: [150, 350], shifts: 5 },
	barista: { emoji: "☕", price: 8000, level: 0, pay: [200, 360], shifts: 5 },
	mechanic: { emoji: "🔧", price: 12_000, level: 0, pay: [200, 400], shifts: 5 },
	programmer: { emoji: "💻", price: 20_000, level: 0, pay: [250, 450], shifts: 5 },
	streamer: { emoji: "🎥", price: 30_000, level: 0, pay: [50, 750], shifts: 5 },
	doctor: { emoji: "🩺", price: 45_000, level: 15, pay: [350, 550], shifts: 5 },
	astronaut: { emoji: "🚀", price: 120_000, level: 30, pay: [500, 700], shifts: 5 },
} as const satisfies Record<string, Job>;

export type JobId = keyof typeof JOBS;

export const JOB_IDS = Object.keys(JOBS) as JobId[];

/** Part of every shift's pay that goes to the job's expenses */
const FEE_PERCENT = 10;

type JobData = Pick<IMemberSchema, "job" | "jobs">;

export const isJob = (id: unknown): id is JobId => typeof id === "string" && Object.hasOwn(JOBS, id);

export const currentJob = (member: Pick<JobData, "job">): JobId => (isJob(member.job) ? member.job : "none");

export const knowsJob = (member: Pick<JobData, "jobs">, id: JobId) => id === "none" || member.jobs.includes(id);

/** `percent` is the server's setting for /work */
export const shiftPay = (id: JobId, percent: number) =>
	JOBS[id].pay.map(credits => Math.round((credits * percent) / 100)) as [min: number, max: number];

export const rollShift = (id: JobId, percent: number, multiplier: number) => {
	const { shifts } = JOBS[id];
	const earned = randomNum(...shiftPay(id, percent)) * multiplier;

	return {
		earned,
		fee: id === "none" ? 0 : Math.round((earned * FEE_PERCENT) / 100),
		message: randomNum(1, shifts),
	};
};

export const switchJob = async (member: { _id: Types.ObjectId }, id: JobId) => {
	const result = await updateMember(
		{ _id: member._id, ...(id !== "none" && { jobs: id }) },
		{ $set: { job: id === "none" ? null : id } },
	);

	return result.matchedCount === 1;
};

/** Pays for the training and switches to the job, one update so a double click can't charge twice */
export const learnJob = async (
	member: { _id: Types.ObjectId } & Pick<IMemberSchema, "guildID">,
	id: JobId,
	label: string,
) => {
	const { price, level } = JOBS[id];
	const result = await updateMember(
		{ _id: member._id, money: { $gte: price }, level: { $gte: level }, jobs: { $ne: id } },
		{
			$inc: { money: -price },
			$set: { job: id },
			$push: { jobs: id, transactions: transaction(label, price, "send") },
		},
	);

	if (!result.modifiedCount) return false;

	recordCredits(member.guildID, "jobs", -price);

	return true;
};
