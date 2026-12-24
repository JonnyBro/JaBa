import { transaction, updateMember } from "@/helpers/economy/economy.js";
import { getXpForNextLevel, translateContext } from "@/helpers/functions.js";
import { BACKGROUNDS, BackgroundId } from "@/helpers/profile/backgrounds.js";
import { drawCard, FrameId, FRAMES } from "@/helpers/profile/card.js";
import { IMemberSchema } from "@/models/MemberModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import useClient from "@/utils/use-client.js";
import { Guild, Interaction, User } from "discord.js";
import { Types } from "mongoose";

/** Paid once, after that any color is free */
export const COLOR_PRICE = 5000;

const FALLBACK_COLOR = "#5865f2";

export interface CardStyle {
	/** Null shows the profile without a picture */
	background: BackgroundId | null;
	frame: FrameId;
	/** Like "#5865f2", null is the bot's own color */
	color: string | null;
}

type CardData = Pick<IMemberSchema, "card" | "cardItems">;

export const isBackground = (id: unknown): id is BackgroundId =>
	typeof id === "string" && Object.hasOwn(BACKGROUNDS, id);
export const isFrame = (id: unknown): id is FrameId => typeof id === "string" && Object.hasOwn(FRAMES, id);
export const isColor = (color: unknown): color is string => typeof color === "string" && /^#[0-9a-f]{6}$/.test(color);

export const defaultColor = () => {
	const color = useClient().configService.get<string>("EMBED_COLOR")?.toLowerCase();

	return isColor(color) ? color : FALLBACK_COLOR;
};

export const getStyle = ({ card }: Pick<IMemberSchema, "card">): CardStyle => ({
	background: isBackground(card.background) ? card.background : null,
	frame: isFrame(card.frame) ? card.frame : "simple",
	color: isColor(card.color) ? card.color : null,
});

export const ownsBackground = ({ cardItems }: Pick<CardData, "cardItems">, id: BackgroundId) =>
	!BACKGROUNDS[id].price || cardItems.includes(`background:${id}`);
export const ownsFrame = ({ cardItems }: Pick<CardData, "cardItems">, id: FrameId) =>
	!FRAMES[id].price || cardItems.includes(`frame:${id}`);
export const ownsColor = ({ cardItems }: Pick<CardData, "cardItems">) => cardItems.includes("color");

/** What the member still has to pay for to use this style */
export const missingItems = (member: Pick<CardData, "cardItems">, { background, frame, color }: CardStyle) => {
	const items: { key: string; price: number }[] = [];

	if (background && !ownsBackground(member, background))
		items.push({ key: `background:${background}`, price: BACKGROUNDS[background].price });
	if (!ownsFrame(member, frame)) items.push({ key: `frame:${frame}`, price: FRAMES[frame].price });
	if (color && !ownsColor(member)) items.push({ key: "color", price: COLOR_PRICE });

	return items;
};

export const stylePrice = (member: Pick<CardData, "cardItems">, style: CardStyle) =>
	missingItems(member, style).reduce((sum, item) => sum + item.price, 0);

/** Buys what is missing and puts everything on at once. False when there aren't enough credits */
export const applyStyle = async (
	member: Pick<IMemberSchema, "cardItems" | "guildID"> & { _id: Types.ObjectId },
	style: CardStyle,
	label: string,
) => {
	const keys = missingItems(member, style).map(item => item.key);
	const price = stylePrice(member, style);

	const result = await updateMember(
		{ _id: member._id, ...(price && { money: { $gte: price }, cardItems: { $nin: keys } }) },
		{
			$set: { card: style },
			...(price && {
				$inc: { money: -price },
				$push: { cardItems: { $each: keys }, transactions: transaction(label, price, "send") },
			}),
		},
	);
	if (!result.matchedCount) return false;

	recordCredits(member.guildID, "profile", -price);

	return true;
};

// Languages put special spaces between digits, the font has only the usual one
const formatExp = (exp: number) => exp.toLocaleString("ru-RU").replace(/\s/g, " ");

export const renderCard = async (
	context: Interaction | Guild,
	user: User,
	{ exp, level }: Pick<IMemberSchema, "exp" | "level">,
	style: CardStyle,
) => {
	const needed = getXpForNextLevel(level);

	return drawCard({
		background: style.background ?? "plain",
		frame: style.frame,
		color: style.color ?? defaultColor(),
		avatarUrl: user.displayAvatarURL({ extension: "png", forceStatic: true, size: 256 }),
		progress: exp / needed,
		level: `${await translateContext(context, "common:LEVEL")} ${level}`,
		exp: `${formatExp(exp)} / ${formatExp(needed)}`,
	});
};
