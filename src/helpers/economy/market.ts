import { formatCredits, giveCredits, takeCredits, updateMember } from "@/helpers/economy/economy.js";
import { FISH, isFish } from "@/helpers/economy/fish.js";
import { giveFish } from "@/helpers/economy/fishing.js";
import { marketFee, minBid } from "@/helpers/economy/market-price.js";
import {
	addToInventory,
	DAY,
	getShopItem,
	heldQuantity,
	isInventoryItem,
	itemLabel,
	takeFromInventory,
	withLock,
} from "@/helpers/economy/shop.js";
import { createT, serverLink } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import MarketLotModel, { IMarketLotSchema } from "@/models/MarketLotModel.js";
import { IMemberSchema } from "@/models/MemberModel.js";
import { recordCredits } from "@/services/economy-stats/index.js";
import { containerMessage, createContainer, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import { Guild, Interaction } from "discord.js";
import { QueryFilter, Types } from "mongoose";

export const MAX_LOTS = 5;
const SALE_TIME = 7 * DAY;
const AUCTION_TIME = DAY;
/** A late bid leaves the others at least this much time to answer */
const LAST_CALL = 5 * 60 * 1000;

export type Lot = IMarketLotSchema;
export type MarketError =
	"BUSY" | "NOT_HELD" | "TOO_MANY" | "GONE" | "OWN" | "LEADING" | "LOW_BID" | "LIMIT" | "NOT_ENOUGH";

type MemberRef = { _id: Types.ObjectId };
type NewLot = Pick<Lot, "goods" | "quantity" | "auction" | "price">;

const parseGoods = (goods: string) => goods.split(":") as [type: string, id: string];

/** Null when the item was deleted from the shop */
export const goodsLabel = async (context: Interaction | Guild, goods: string) => {
	const [type, id] = parseGoods(goods);
	if (type === "fish")
		return isFish(id) ? `${FISH[id].emoji} ${await createT(context, "economy/fishing")(`FISH:${id}`)}` : null;

	const item = await getShopItem((context instanceof Guild ? context.id : context.guildId)!, id);
	return item && itemLabel(item);
};

/** Everything the member can put up for sale */
export const sellableGoods = (member: Pick<IMemberSchema, "fish" | "inventory">) => [
	...member.fish.filter(({ held }) => held > 0).map(({ kind, held }) => ({ goods: `fish:${kind}`, quantity: held })),
	...member.inventory
		.filter(({ quantity }) => quantity > 0)
		.map(({ item, quantity }) => ({ goods: `item:${item}`, quantity })),
];

const takeGoods = async (member: MemberRef, { goods, quantity }: Pick<Lot, "goods" | "quantity">) => {
	const [type, id] = parseGoods(goods);
	if (type === "item") return takeFromInventory(member, new Types.ObjectId(id), quantity);

	const result = await updateMember(
		{ _id: member._id, fish: { $elemMatch: { kind: id, held: { $gte: quantity } } } } as QueryFilter<IMemberSchema>,
		{ $inc: { "fish.$.held": -quantity } },
	);

	return result.modifiedCount === 1;
};

const giveGoods = async (lot: Pick<Lot, "guildId" | "goods" | "quantity">, userId: string) => {
	const member = await useClient().getMemberData(lot.guildId, userId);
	const [type, id] = parseGoods(lot.goods);

	if (type === "item") await addToInventory(member, new Types.ObjectId(id), lot.quantity);
	else await giveFish(member, id, lot.quantity);
};

const refundBid = async (guild: Guild, lot: Pick<Lot, "bid" | "bidderId">) => {
	if (!lot.bidderId) return;

	const member = await useClient().getMemberData(guild.id, lot.bidderId);
	await giveCredits(member, lot.bid, await createT(guild, "economy/market")("TRANSACTION_REFUND"));
};

const notify = async (guild: Guild, userId: string, lot: Lot, key: string, credits = 0) => {
	const t = createT(guild, "economy/market");
	const text = await t(`DM:${key}`, {
		item: `**${(await goodsLabel(guild, lot.goods)) ?? "?"}** x${lot.quantity}`,
		credits: await formatCredits(guild, credits),
		server: serverLink(guild),
	});

	// Many members have DMs closed
	await useClient()
		.users.send(userId, containerMessage(createContainer().addTextDisplayComponents(createText(text))))
		.catch(() => null);
};

export const getLots = (guildId: string, sellerId?: string) =>
	MarketLotModel.find({ guildId, endsAt: { $gt: new Date() }, ...(sellerId && { sellerId }) })
		.sort({ endsAt: 1 })
		.lean();

export const getLot = (guildId: string, id: string) =>
	Types.ObjectId.isValid(id)
		? MarketLotModel.findOne({ _id: id, guildId, endsAt: { $gt: new Date() } }).lean()
		: null;

export const createLot = (guild: Guild, userId: string, lot: NewLot) =>
	withLock(`${guild.id}:${userId}`, async (): Promise<Lot | MarketError> => {
		if ((await MarketLotModel.countDocuments({ guildId: guild.id, sellerId: userId })) >= MAX_LOTS)
			return "TOO_MANY";

		const member = await useClient().getMemberData(guild.id, userId);
		if (!(await goodsLabel(guild, lot.goods)) || !(await takeGoods(member, lot))) return "NOT_HELD";

		try {
			const created = await MarketLotModel.create({
				...lot,
				guildId: guild.id,
				sellerId: userId,
				endsAt: new Date(Date.now() + (lot.auction ? AUCTION_TIME : SALE_TIME)),
			});

			return created.toObject();
		} catch (error) {
			await giveGoods({ ...lot, guildId: guild.id }, userId);
			throw error;
		}
	});

/** The lot is already closed, so nobody else can get it */
const settle = async (guild: Guild, lot: Lot, buyerId: string, price: number) => {
	await giveGoods(lot, buyerId);

	const fee = marketFee(price);
	const seller = await useClient().getMemberData(guild.id, lot.sellerId);
	const item = (await goodsLabel(guild, lot.goods)) ?? "?";
	const label = await createT(guild, "economy/market")("TRANSACTION_SOLD", { item });
	await giveCredits(seller, price - fee, label);
	recordCredits(guild.id, "market", -fee);

	await notify(guild, lot.sellerId, lot, "SOLD", price - fee);
};

const exceedsLimit = async (member: Pick<IMemberSchema, "inventory">, lot: Lot) => {
	const [type, id] = parseGoods(lot.goods);
	const item = type === "item" ? await getShopItem(lot.guildId, id) : null;
	if (!item || !isInventoryItem(item) || item.perUserLimit === null) return false;

	return heldQuantity(member, id) + lot.quantity > item.perUserLimit;
};

/** Takes the credits first and returns them if someone else was faster */
const pay = async (guild: Guild, member: MemberRef, lot: Lot, price: number, claim: () => Promise<Lot | null>) => {
	const t = createT(guild, "economy/market");
	const item = (await goodsLabel(guild, lot.goods)) ?? "?";
	if (!(await takeCredits(member, price, await t(lot.auction ? "TRANSACTION_BID" : "TRANSACTION_BUY", { item }))))
		return "NOT_ENOUGH" as const;

	const refund = async () => giveCredits(member, price, await t("TRANSACTION_REFUND"));

	let claimed: Lot | null;
	try {
		claimed = await claim();
	} catch (error) {
		await refund();
		throw error;
	}
	if (!claimed) await refund();

	return claimed ?? ("GONE" as const);
};

export const buyLot = async (guild: Guild, userId: string, id: string): Promise<Lot | MarketError> => {
	const lot = await getLot(guild.id, id);
	if (!lot || lot.auction) return "GONE";
	if (lot.sellerId === userId) return "OWN";

	const member = await useClient().getMemberData(guild.id, userId);
	if (await exceedsLimit(member, lot)) return "LIMIT";

	const bought = await pay(guild, member, lot, lot.price, async () =>
		MarketLotModel.findOneAndDelete({ _id: lot._id, endsAt: { $gt: new Date() } }).lean(),
	);
	if (typeof bought !== "string") await settle(guild, bought, userId, bought.price);

	return bought;
};

export const placeBid = async (guild: Guild, userId: string, id: string, bid: number): Promise<Lot | MarketError> => {
	const lot = await getLot(guild.id, id);
	if (!lot?.auction) return "GONE";
	if (lot.sellerId === userId) return "OWN";
	if (lot.bidderId === userId) return "LEADING";
	if (bid < minBid(lot)) return "LOW_BID";

	const member = await useClient().getMemberData(guild.id, userId);
	if (await exceedsLimit(member, lot)) return "LIMIT";

	const updated = await pay(guild, member, lot, bid, async () =>
		MarketLotModel.findOneAndUpdate(
			{ _id: lot._id, bid: lot.bid, bidderId: lot.bidderId, endsAt: { $gt: new Date() } },
			{ $set: { bid, bidderId: userId }, $max: { endsAt: new Date(Date.now() + LAST_CALL) } },
			{ returnDocument: "after" },
		).lean(),
	);
	if (typeof updated === "string") return updated;

	if (lot.bidderId) {
		await refundBid(guild, lot);
		await notify(guild, lot.bidderId, lot, "OUTBID", bid);
	}

	return updated;
};

/** Only while nobody has made a bid */
export const cancelLot = async (guild: Guild, userId: string, id: string) => {
	if (!Types.ObjectId.isValid(id)) return false;

	const lot = await MarketLotModel.findOneAndDelete({
		_id: id,
		guildId: guild.id,
		sellerId: userId,
		bidderId: null,
	}).lean();
	if (lot) await giveGoods(lot, userId);

	return !!lot;
};

/** For deleted items and reset members: bidders get their credits back, the seller gets nothing */
export const removeLots = async (guild: Guild, filter: Partial<Pick<Lot, "sellerId" | "goods">>) => {
	const lots = await MarketLotModel.find({ ...filter, guildId: guild.id }).lean();

	for (const { _id } of lots) {
		const lot = await MarketLotModel.findOneAndDelete({ _id }).lean();
		if (lot) await refundBid(guild, lot);
	}
};

const endLot = async (guild: Guild, id: Types.ObjectId) => {
	// A late bid could have moved the end
	const lot = await MarketLotModel.findOneAndDelete({ _id: id, endsAt: { $lte: new Date() } }).lean();
	if (!lot) return;

	if (!lot.bidderId) {
		await giveGoods(lot, lot.sellerId);
		await notify(guild, lot.sellerId, lot, "EXPIRED");
		return;
	}

	await settle(guild, lot, lot.bidderId, lot.bid);
	await notify(guild, lot.bidderId, lot, "WON", lot.bid);
};

export const endLots = async () => {
	const { guilds } = useClient();
	const lots = await MarketLotModel.find({ endsAt: { $lte: new Date() } }).lean();

	for (const lot of lots) {
		// Waits until Discord is back, or until the bot is added to the server again
		const guild = guilds.cache.get(lot.guildId);
		if (!guild?.available) continue;

		await endLot(guild, lot._id).catch(error => logger.error(`[Market] Failed to end lot ${lot._id}:`, error));
	}
};
