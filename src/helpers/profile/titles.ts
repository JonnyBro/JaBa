import { updateMember } from "@/helpers/economy/economy.js";
import { JOB_IDS, knowsJob } from "@/helpers/economy/jobs.js";
import { findPet, PET_IDS } from "@/helpers/economy/pets.js";
import GoalModel from "@/models/GoalModel.js";
import LotteryModel from "@/models/LotteryModel.js";
import { IMemberSchema } from "@/models/MemberModel.js";
import useClient from "@/utils/use-client.js";
import { Types } from "mongoose";

type Member = IMemberSchema & { _id: Types.ObjectId };

interface Stats {
	member: Member;
	rep: number;
	secrets: string[];
}

interface Goal {
	target: number;
	value: (stats: Stats) => number;
}

interface Title {
	emoji: string;
	price: number;
	/** What to do to earn it, null can only be bought */
	goal: Goal | null;
}

const bought = (emoji: string, price: number): Title => ({ emoji, price, goal: null });
const earned = (emoji: string, target: number, value: Goal["value"]): Title => ({
	emoji,
	price: 0,
	goal: { target, value },
});
const PAID_JOBS = JOB_IDS.filter(id => id !== "none");
const hours = (minutes: number) => Math.floor((minutes ?? 0) / 60);

export const TITLES = {
	novice: bought("🌱", 0),
	gambler: bought("🃏", 10_000),
	rich: bought("💰", 100_000),
	legend: bought("👑", 500_000),
	worker: earned("🛠️", PAID_JOBS.length, ({ member }) => PAID_JOBS.filter(id => knowsJob(member, id)).length),
	zoo: earned("🐾", PET_IDS.length, ({ member }) => PET_IDS.filter(id => findPet(member, id)).length),
	regular: earned("📅", 30, ({ member }) => member.dailyStreak),
	veteran: earned("🎖️", 100, ({ member }) => member.level),
	voice: earned("🎙️", 100, ({ member }) => hours(member.voiceMinutes)),
	streamer: earned("📺", 50, ({ member }) => hours(member.streamMinutes)),
	face: earned("📸", 25, ({ member }) => hours(member.cameraMinutes)),
	soul: earned("🎩", 50, ({ rep }) => rep),
	recruiter: earned("📣", 5, ({ member }) => member.invites),
	ambassador: earned("🌍", 25, ({ member }) => member.invites),
	hunter: earned("🍪", 10, ({ member }) => member.gingerbreadDays),
	seeker: earned("🔍", 10, ({ secrets }) => secrets.length),
	// These two aren't counted, they are given for a single event
	lucky: earned("🍀", 1, () => 0),
	patron: earned("🤝", 1, () => 0),
} satisfies Record<string, Title>;

export type TitleId = keyof typeof TITLES;
export const TITLE_IDS = Object.keys(TITLES) as TitleId[];

export const isTitle = (id: unknown): id is TitleId => typeof id === "string" && Object.hasOwn(TITLES, id);
export const titleKey = (id: TitleId) => `title:${id}`;

const getGoalOf = (id: TitleId): Goal | null => TITLES[id].goal;

export const ownsTitle = ({ cardItems }: Pick<IMemberSchema, "cardItems">, id: TitleId) =>
	(!TITLES[id].price && !getGoalOf(id)) || cardItems.includes(titleKey(id));

/** Not earned yet, and credits won't help */
export const isTitleLocked = (member: Pick<IMemberSchema, "cardItems">, id: TitleId | null) =>
	!!id && !!getGoalOf(id) && !ownsTitle(member, id);

export const titleProgress = (stats: Stats, id: TitleId) => {
	const goal = getGoalOf(id);
	if (!goal) return null;

	return { target: goal.target, value: ownsTitle(stats.member, id) ? goal.target : (goal.value(stats) ?? 0) };
};

export const giveTitle = (member: { _id: Types.ObjectId }, id: TitleId) =>
	updateMember({ _id: member._id }, { $addToSet: { cardItems: titleKey(id) } });

const EVENTS: Partial<Record<TitleId, (guildId: string, userId: string) => Promise<unknown>>> = {
	lucky: (guildId, winnerId) => LotteryModel.exists({ guildId, winnerId, ended: true }),
	// A goal that is being cancelled is also ended for a moment
	patron: (guildId, userId) =>
		GoalModel.exists({
			guildId,
			ended: true,
			"entries.userId": userId,
			$expr: { $gte: ["$collected", "$target"] },
		}),
};

/** The member's data with the titles they have earned by now. A title stays even if its numbers go down later */
export const loadTitles = async (guildId: string, userId: string) => {
	const client = useClient();
	const [member, { rep, secrets }] = await Promise.all([
		client.getMemberData(guildId, userId),
		client.getUserData(userId),
	]);
	const stats = { member, rep, secrets };

	const checked = await Promise.all(
		TITLE_IDS.filter(id => isTitleLocked(member, id)).map(async id => {
			const { target, value } = getGoalOf(id)!;

			return value(stats) >= target || (await EVENTS[id]?.(guildId, userId)) ? id : null;
		}),
	);
	const reached = checked.filter(id => id !== null);
	if (!reached.length) return stats;

	await updateMember({ _id: member._id }, { $addToSet: { cardItems: { $each: reached.map(titleKey) } } });

	return { member: await client.getMemberData(guildId, userId), rep, secrets };
};
