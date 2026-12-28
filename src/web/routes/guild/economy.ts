import { moveCredits, transferCredits } from "@/helpers/economy/bank.js";
import { buyCustomRole, editCustomRole, extendCustomRole, RoleResult } from "@/helpers/economy/custom-role.js";
import { getEconomySettings } from "@/helpers/economy/economy-settings.js";
import { formatCredits } from "@/helpers/economy/economy.js";
import { buyLot, cancelLot, createLot, MAX_LOTS, placeBid, sellableGoods } from "@/helpers/economy/market.js";
import { MAX_PRICE } from "@/helpers/economy/market-price.js";
import { isInt, translateContext } from "@/helpers/functions.js";
import { catchGingerbread } from "@/helpers/economy/gingerbread.js";
import { contribute } from "@/helpers/economy/goal.js";
import { isJob, knowsJob, learnJob, switchJob } from "@/helpers/economy/jobs.js";
import { buyTickets, getLottery } from "@/helpers/economy/lottery.js";
import {
	applyStyle,
	CardStyle,
	getStyle,
	isBackground,
	isColor,
	isFrame,
	renderCard,
	stylePrice,
} from "@/helpers/profile/style.js";
import { isTitle, isTitleLocked } from "@/helpers/profile/titles.js";
import { ensureMembers } from "@/helpers/members-cache.js";
import {
	buyPet,
	cleanPetName,
	feedPet,
	feedPrice,
	findPet,
	isFull,
	isPet,
	renamePet,
	switchPet,
} from "@/helpers/economy/pets.js";
import { buyItem, getShopItem, giftItem, sellItem, useItem } from "@/helpers/economy/shop.js";
import useClient from "@/utils/use-client.js";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { getEconomy, getLotteryChannel } from "../../economy.js";
import { getActor, requireMember, restrictChanges } from "../../member.js";
import { fail, send } from "../../utils.js";

const MAX_RECIPIENTS = 8;

const getMember = (req: FastifyRequest) => useClient().getMemberData(req.guild.id, req.session.user!.id);

const failWith = async (req: FastifyRequest, reply: FastifyReply, key: string, args?: Record<string, unknown>) =>
	fail(reply, 400, await translateContext(req.guild, key, args));

const getRecipient = async (req: FastifyRequest, reply: FastifyReply) => {
	const userId = (req.body as { userId?: unknown } | undefined)?.userId;
	const member =
		typeof userId === "string" && userId ? await req.guild.members.fetch(userId).catch(() => null) : null;

	let error: string | null = null;
	if (!member) error = "misc:USER_NOT_FOUND";
	else if (member.user.bot) error = "misc:BOT_USER";
	else if (member.id === req.session.user!.id) error = "misc:CANT_YOURSELF";

	if (error) await failWith(req, reply, error);

	return error ? null : member;
};

const parseCredits = (req: FastifyRequest) => {
	const amount = (req.body as { amount?: unknown } | undefined)?.amount;

	return Number.isSafeInteger(amount) && (amount as number) > 0 ? (amount as number) : null;
};

const formatPlainCredits = async (req: FastifyRequest, credits: number) =>
	(await formatCredits(req.guild, credits)).replaceAll("*", "");

const parseRoleStyle = (req: FastifyRequest) => {
	const { name, color } = (req.body ?? {}) as { name?: unknown; color?: unknown };
	if (typeof name !== "string" || typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;

	return { name, color: parseInt(color.slice(1), 16) };
};

/** Null when something in it is unknown */
const parseStyle = ({ background, frame, color, title }: Record<string, unknown>): CardStyle | null => {
	if (background !== null && !isBackground(background)) return null;
	if (color !== null && !isColor(color)) return null;

	if (title !== null && !isTitle(title)) return null;

	return isFrame(frame) ? { background, frame, color, title } : null;
};

const replyRole = async (req: FastifyRequest, reply: FastifyReply, result: RoleResult) => {
	if (result.ok) return send(reply, await getEconomy(req));
	if (result.error === "DISABLED") return failWith(req, reply, "misc:COMMAND_DISABLED");

	const { price } = (await getEconomySettings(req.guild.id)).role;

	return failWith(req, reply, `economy/role:ERRORS:${result.error}`, {
		credits: await formatPlainCredits(req, price),
	});
};

const failMarket = (req: FastifyRequest, reply: FastifyReply, error: string) =>
	failWith(req, reply, `economy/market:ERRORS:${error}`, { max: MAX_LOTS });

const replyMarket = async (req: FastifyRequest, reply: FastifyReply, result: object | string) =>
	typeof result === "string" ? failMarket(req, reply, result) : send(reply, await getEconomy(req));

export default async function economyRoutes(fastify: FastifyInstance) {
	fastify.addHook("preHandler", requireMember);
	fastify.addHook("preHandler", restrictChanges);

	fastify.get("/economy", async (req, reply) => send(reply, await getEconomy(req)));

	fastify.post("/economy/gingerbread", async (req, reply) => {
		const label = await translateContext(req.guild, "economy/profile:GINGERBREAD");

		return send(reply, { reward: await catchGingerbread(req.guild.id, req.session.user!.id, label) });
	});

	fastify.post("/economy/jobs/:jobId/learn", async (req, reply) => {
		const { jobId } = req.params as { jobId: string };
		if (!isJob(jobId)) return fail(reply, 404, "Job not found");

		const memberData = await getMember(req);
		if (knowsJob(memberData, jobId)) return fail(reply, 409, "You already know this job");

		const job = await translateContext(req.guild, `economy/jobs:NAMES:${jobId}`);
		const label = await translateContext(req.guild, "economy/jobs:TRANSACTION", { job });
		if (!(await learnJob(memberData, jobId, label))) return fail(reply, 400, "Not enough credits or level");

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/jobs/:jobId/select", async (req, reply) => {
		const { jobId } = req.params as { jobId: string };
		if (!isJob(jobId)) return fail(reply, 404, "Job not found");

		if (!(await switchJob(await getMember(req), jobId))) return fail(reply, 400, "You haven't learned this job");

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/pets/:petId/buy", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		if (!isPet(petId)) return fail(reply, 404, "Pet not found");

		const memberData = await getMember(req);
		if (findPet(memberData, petId)) return fail(reply, 409, "You already have this pet");

		const pet = await translateContext(req.guild, `economy/pets:NAMES:${petId}`);
		const label = await translateContext(req.guild, "economy/pets:TRANSACTION_BUY", { pet });
		if (!(await buyPet(memberData, petId, label))) return fail(reply, 400, "Not enough credits or level");

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/pets/:petId/select", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		const memberData = await getMember(req);
		if (!isPet(petId) || !findPet(memberData, petId)) return fail(reply, 404, "Pet not found");

		await switchPet(memberData, petId);

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/pets/:petId/feed", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		const memberData = await getMember(req);
		const pet = isPet(petId) && findPet(memberData, petId);
		if (!pet) return fail(reply, 404, "Pet not found");
		if (isFull(pet)) return fail(reply, 409, "The pet is full");

		const name = await translateContext(req.guild, `economy/pets:NAMES:${pet.kind}`);
		const label = await translateContext(req.guild, "economy/pets:TRANSACTION_FEED", { pet: name });
		if (!(await feedPet(memberData, pet, feedPrice(pet), label))) return fail(reply, 400, "Not enough credits");

		return send(reply, await getEconomy(req));
	});

	fastify.put("/economy/pets/:petId/name", async (req, reply) => {
		const { petId } = req.params as { petId: string };
		const name = (req.body as { name?: unknown } | undefined)?.name;
		if (typeof name !== "string") return fail(reply, 400, "Name must be a string");

		const memberData = await getMember(req);
		if (!isPet(petId) || !findPet(memberData, petId)) return fail(reply, 404, "Pet not found");

		await renamePet(memberData, petId, cleanPetName(name));

		return send(reply, await getEconomy(req));
	});

	for (const action of ["deposit", "withdraw"] as const)
		fastify.post(`/economy/bank/${action}`, async (req, reply) => {
			const credits = parseCredits(req);
			if (!credits) return failWith(req, reply, "misc:MORE_THAN_ZERO");

			if (!(await moveCredits(req.guild, req.session.user!.id, action, credits)))
				return failWith(
					req,
					reply,
					action === "deposit" ? "economy/bank:NOT_ENOUGH_CREDITS" : "economy/bank:NOT_ENOUGH_BANK",
				);

			return send(reply, await getEconomy(req));
		});

	fastify.post("/economy/bank/transfer", async (req, reply) => {
		const credits = parseCredits(req);
		if (!credits) return failWith(req, reply, "misc:MORE_THAN_ZERO");

		const recipient = await getRecipient(req, reply);
		if (!recipient) return;

		const actor = (await getActor(req))!;
		if (!(await transferCredits(req.guild, actor.user, recipient.user, credits)))
			return failWith(req, reply, "economy/bank:NOT_ENOUGH_BANK");

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/shop/:itemId/buy", async (req, reply) => {
		const { itemId } = req.params as { itemId: string };
		const item = await getShopItem(req.guild.id, itemId);
		if (!item) return failWith(req, reply, "economy/shop:ERRORS:NOT_FOUND");

		const label = await translateContext(req.guild, "economy/shop:TRANSACTION", { item: item.name });
		const result = await buyItem((await getActor(req))!, itemId, label);
		if (!result.ok)
			return failWith(req, reply, `economy/shop:ERRORS:${result.error}`, {
				level: item.requiredLevel,
				credits: await formatPlainCredits(req, item.price),
			});

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/inventory/:itemId/use", async (req, reply) => {
		const { itemId } = req.params as { itemId: string };
		const result = await useItem((await getActor(req))!, itemId);
		if (result === "BUSY") return failWith(req, reply, "economy/shop:ERRORS:BUSY");
		if (typeof result === "string") return failWith(req, reply, `economy/inventory:${result}`);

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/inventory/:itemId/sell", async (req, reply) => {
		const { itemId } = req.params as { itemId: string };
		const item = await getShopItem(req.guild.id, itemId);
		const label = await translateContext(req.guild, "economy/inventory:TRANSACTION_SELL", {
			item: item?.name ?? "?",
		});

		const result = await sellItem((await getActor(req))!, itemId, label);
		if (result === "BUSY") return failWith(req, reply, "economy/shop:ERRORS:BUSY");
		if (typeof result === "string") return failWith(req, reply, `economy/inventory:${result}`);

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/inventory/:itemId/gift", async (req, reply) => {
		const { itemId } = req.params as { itemId: string };
		const recipient = await getRecipient(req, reply);
		if (!recipient) return;

		const result = await giftItem((await getActor(req))!, recipient, itemId);
		if (result === "BUSY") return failWith(req, reply, "economy/shop:ERRORS:BUSY");
		if (result === "LIMIT")
			return failWith(req, reply, "economy/inventory:RECEIVER_LIMIT", { user: recipient.displayName });
		if (typeof result === "string") return failWith(req, reply, "economy/inventory:NOT_HELD");

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/role", async (req, reply) => {
		const style = parseRoleStyle(req);
		if (!style) return fail(reply, 400, "Name and color are required");

		const label = await translateContext(req.guild, "economy/role:TRANSACTION");

		return replyRole(req, reply, await buyCustomRole((await getActor(req))!, style, label));
	});

	fastify.put("/economy/role", async (req, reply) => {
		const style = parseRoleStyle(req);
		if (!style) return fail(reply, 400, "Name and color are required");

		return replyRole(req, reply, await editCustomRole((await getActor(req))!, style));
	});

	fastify.post("/economy/role/extend", async (req, reply) => {
		const label = await translateContext(req.guild, "economy/role:TRANSACTION");

		return replyRole(req, reply, await extendCustomRole((await getActor(req))!, label));
	});

	fastify.post("/economy/lottery/tickets", async (req, reply) => {
		const { count, price } = (req.body ?? {}) as { count?: unknown; price?: unknown };
		if (!Number.isSafeInteger(count) || (count as number) < 1 || !Number.isSafeInteger(price))
			return fail(reply, 400, "Ticket count and price must be whole numbers");

		const { enabled, maxTickets } = (await getEconomySettings(req.guild.id)).lottery;
		if (!enabled) return failWith(req, reply, "misc:COMMAND_DISABLED");

		const tickets = count as number;
		const ticketPrice = price as number;
		const running = await getLottery(req.guild.id);
		// Without a channel there would be nowhere to post the result
		const channelId = running?.channelId ?? (await getLotteryChannel(req.guild))?.id;
		if (!channelId) return failWith(req, reply, "economy/lottery:ERRORS:NO_CHANNEL");

		const result = await buyTickets((await getActor(req))!, channelId, tickets, ticketPrice);
		if (!result.ok)
			return failWith(req, reply, `economy/lottery:ERRORS:${result.error}`, {
				credits: await formatPlainCredits(req, tickets * ticketPrice),
				limit: maxTickets,
			});

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/market", async (req, reply) => {
		const { goods, quantity, auction, price } = (req.body ?? {}) as Record<string, unknown>;
		if (!isInt(quantity, 1, MAX_PRICE) || !isInt(price, 1, MAX_PRICE)) return failMarket(req, reply, "NUMBER");

		const owned = sellableGoods(await getMember(req)).find(entry => entry.goods === goods);
		if (!owned) return failMarket(req, reply, "NOT_HELD");

		const lot = { goods: owned.goods, quantity, auction: auction === true, price };

		return replyMarket(req, reply, await createLot(req.guild, req.session.user!.id, lot));
	});

	fastify.post("/economy/market/:lotId/buy", async (req, reply) => {
		const { lotId } = req.params as { lotId: string };

		return replyMarket(req, reply, await buyLot(req.guild, req.session.user!.id, lotId));
	});

	fastify.post("/economy/market/:lotId/bid", async (req, reply) => {
		const { lotId } = req.params as { lotId: string };
		const bid = parseCredits(req);
		if (!bid) return failMarket(req, reply, "NUMBER");

		return replyMarket(req, reply, await placeBid(req.guild, req.session.user!.id, lotId, bid));
	});

	fastify.post("/economy/market/:lotId/cancel", async (req, reply) => {
		const { lotId } = req.params as { lotId: string };
		if (!(await cancelLot(req.guild, req.session.user!.id, lotId))) return failMarket(req, reply, "HAS_BID");

		return send(reply, await getEconomy(req));
	});

	fastify.post("/economy/goal/contribute", async (req, reply) => {
		const credits = parseCredits(req);
		if (!credits) return failWith(req, reply, "misc:MORE_THAN_ZERO");

		const result = await contribute((await getActor(req))!, credits);
		if (!result.ok)
			return failWith(req, reply, `economy/goal:ERRORS:${result.error}`, {
				credits: await formatPlainCredits(req, credits),
			});

		return send(reply, await getEconomy(req));
	});

	/** The member's own picture, or one with the style they are trying on */
	fastify.get("/economy/card", async (req, reply) => {
		const query = req.query as Record<string, string | undefined>;
		const memberData = await getMember(req);
		const style = query.frame
			? parseStyle({
					background: query.background || null,
					frame: query.frame,
					color: query.color || null,
					title: query.title || null,
				})
			: getStyle(memberData);
		if (!style) return fail(reply, 400, "Unknown style");

		const image = await renderCard(req.guild, (await getActor(req))!.user, memberData, style);

		return reply.type("image/webp").header("Cache-Control", "no-store").send(image);
	});

	fastify.put("/economy/card", async (req, reply) => {
		const style = parseStyle((req.body ?? {}) as Record<string, unknown>);
		if (!style) return fail(reply, 400, "Unknown style");

		const memberData = await getMember(req);
		if (isTitleLocked(memberData, style.title)) return failWith(req, reply, "economy/card:TITLE_LOCKED");

		const price = stylePrice(memberData, style);
		const label = await translateContext(req.guild, "economy/card:TRANSACTION");
		if (!(await applyStyle(memberData, style, label)))
			return failWith(req, reply, "economy/role:ERRORS:NOT_ENOUGH", {
				credits: await formatPlainCredits(req, price),
			});

		return send(reply, await getEconomy(req));
	});

	/** People to send credits and gifts to */
	fastify.get("/economy/recipients", async (req, reply) => {
		const q = String((req.query as { q?: unknown }).q ?? "")
			.trim()
			.toLowerCase();

		await ensureMembers(req.guild);

		const found = req.guild.members.cache
			.filter(
				m =>
					!m.user.bot &&
					m.id !== req.session.user!.id &&
					(!q ||
						m.id === q ||
						m.user.username.toLowerCase().includes(q) ||
						m.displayName.toLowerCase().includes(q)),
			)
			.map(m => ({
				id: m.id,
				username: m.user.username,
				displayName: m.displayName,
				avatar: m.displayAvatarURL({ size: 64 }),
			}))
			.sort((a, b) => a.displayName.localeCompare(b.displayName));

		return send(reply, found.slice(0, MAX_RECIPIENTS));
	});
}
