import { cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { MARKET_FEE, marketFee, MAX_PRICE, minBid } from "@/helpers/economy/market-price.js";
import {
	buyLot,
	cancelLot,
	createLot,
	getLot,
	getLots,
	goodsLabel,
	Lot,
	MarketError,
	MAX_LOTS,
	placeBid,
	sellableGoods,
} from "@/helpers/economy/market.js";
import { pageRow, paginate } from "@/helpers/economy/shop.js";
import { createT, getLocalizedDesc, isInt, shortenString } from "@/helpers/functions.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonStyle,
	Interaction,
	InteractionContextType,
	LabelBuilder,
	MenuActionItemBuilder,
	MenuActionItemInteraction,
	MenuActionItemStyle,
	MessageFlags,
	ModalBuilder,
	ModalSubmitInteraction,
	OverflowMenuBuilder,
	SectionBuilder,
	StringSelectMenuBuilder,
	StringSelectMenuInteraction,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";

const client = useClient();

const MARKET_ID = "ECO_MARKET";
const GOODS_SELECT_ID = "ECO_MARKET_GOODS";
const MODAL_TIMEOUT = 5 * 60 * 1000;
const MAX_LABEL = 100;
// A message can have 40 components, a lot takes up to 5 with its menu
const LOTS_PER_PAGE = 5;

export const data: CommandData = {
	name: "market",
	...getLocalizedDesc("economy/market:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

type View = "all" | "mine";

const toView = (text: string): View => (text === "mine" ? "mine" : "all");

const getMember = (interaction: Interaction) => client.getMemberData(interaction.guildId!, interaction.user.id);

const button = (action: string, label: string, emoji: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(`${MARKET_ID}:${action}`).setLabel(label).setEmoji(emoji).setStyle(style);

const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);

const plain = (text: string) => text.replace(/\*/g, "");

const finish = async (interaction: Interaction, container: ReturnType<typeof createContainer>, status?: string) => {
	if (status) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(status));

	const t = createT(interaction, "economy/market");
	const { money } = await getMember(interaction);
	const cash = await t("CASH", { credits: await formatCredits(interaction, money) });

	return containerMessage(container.addTextDisplayComponents(createText(`-# ${cash}`)));
};

const lotName = async (interaction: Interaction, lot: Lot) =>
	`${(await goodsLabel(interaction, lot.goods)) ?? "?"} x${lot.quantity}`;

/** What this member can do with the lot */
const lotItems = async (interaction: Interaction, lot: Lot, view: View, page: number) => {
	const t = createT(interaction, "economy/market");
	const item = (action: string, label: string, emoji: string) =>
		new MenuActionItemBuilder()
			.setCustomId(`${MARKET_ID}:${action}:${lot._id}:${view}:${page}`)
			.setLabel(label)
			.setEmoji({ name: emoji });

	if (lot.sellerId === interaction.user.id) {
		const cancelItem = item("cancel", await t("CANCEL"), "✖️").setStyle(MenuActionItemStyle.Danger);
		return [lot.bid ? cancelItem.setDisabled().setDescription(await t("ERRORS:HAS_BID")) : cancelItem];
	}

	if (!lot.auction)
		return [item("buy", await t("BUY"), "🛒").setDescription(plain(await formatCredits(interaction, lot.price)))];

	const customBid = item("bid", await t("CUSTOM_BID"), "✏️");
	if (lot.bidderId === interaction.user.id) return [customBid.setDisabled().setDescription(await t("YOU_LEAD"))];

	const amount = minBid(lot);
	const credits = plain(await formatCredits(interaction, amount));

	return [
		item("bid", await t("MIN_BID", { credits }), "🔨").setCustomId(
			`${MARKET_ID}:minbid:${lot._id}:${view}:${page}:${amount}`,
		),
		customBid,
	];
};

const lotSection = async (interaction: Interaction, lot: Lot, view: View, page: number) => {
	const t = createT(interaction, "economy/market");
	const price = lot.bid || lot.price;
	const own = lot.sellerId === interaction.user.id;

	const name = `${lot.auction ? "🔨" : "🏷️"} **${await lotName(interaction, lot)}**`;
	const priceText = await t(lot.bid ? "BID" : lot.auction ? "START_PRICE" : "PRICE", {
		credits: await formatCredits(interaction, price),
	});
	const details = own
		? await t("PAYOUT", { credits: await formatCredits(interaction, price - marketFee(price)) })
		: await t("SELLER", { user: `<@${lot.sellerId}>` });
	const ends = await t("ENDS", { time: cooldownTime(lot.endsAt.getTime()) });
	const items = await lotItems(interaction, lot, view, page);

	return new SectionBuilder()
		.addTextDisplayComponents(createText(`${name}\n${priceText}\n-# ${details} | ${ends}`))
		.setOverflowMenuAccessory(new OverflowMenuBuilder().addGroups(group => group.addComponents(items)));
};

const renderLots = async (interaction: Interaction, view: View, requestedPage = 0, status?: string) => {
	const lots = await getLots(interaction.guildId!, view === "mine" ? interaction.user.id : undefined);
	const { page, pages, slice } = paginate(lots, requestedPage, LOTS_PER_PAGE);

	const t = createT(interaction, "economy/market");
	const container = createContainer()
		.addTextDisplayComponents(
			createText(`## 🏪 ${await t(view === "mine" ? "MINE" : "TITLE")}\n-# ${await t("HINT")}`),
		)
		.addSeparatorComponents(createSeparator());

	if (slice.length)
		container.addSectionComponents(await Promise.all(slice.map(lot => lotSection(interaction, lot, view, page))));
	else container.addTextDisplayComponents(createText(await t("EMPTY")));

	if (pages > 1) container.addActionRowComponents(pageRow(`${MARKET_ID}:${view}`, page, pages));

	container.addActionRowComponents(
		row(
			button("goods", await t("SELL"), "💰", ButtonStyle.Success),
			view === "mine" ? button("all", await t("ALL"), "🏪") : button("mine", await t("MINE"), "📦"),
		),
	);

	return finish(interaction, container, status);
};

const renderGoods = async (interaction: Interaction, requestedPage = 0, status?: string) => {
	const goods = await Promise.all(
		sellableGoods(await getMember(interaction)).map(async entry => ({
			...entry,
			name: await goodsLabel(interaction, entry.goods),
		})),
	);
	const { page, pages, slice } = paginate(
		goods.filter(entry => entry.name),
		requestedPage,
	);

	const t = createT(interaction, "economy/market");
	const container = createContainer()
		.addTextDisplayComponents(
			createText(`## 💰 ${await t("SELL")}\n-# ${await t("SELL_HINT", { fee: MARKET_FEE, max: MAX_LOTS })}`),
		)
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(
			createText(slice.map(entry => `**${entry.name}** x${entry.quantity}`).join("\n") || (await t("NO_GOODS"))),
		);

	if (slice.length)
		container.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(`${GOODS_SELECT_ID}:${page}`)
					.setPlaceholder(await t("SELECT_GOODS"))
					.addOptions(
						slice.map(entry => ({
							label: shortenString(`${entry.name} x${entry.quantity}`, MAX_LABEL),
							value: entry.goods,
						})),
					),
			),
		);
	if (pages > 1) container.addActionRowComponents(pageRow(`${MARKET_ID}:goods`, page, pages));

	container.addActionRowComponents(row(button("all", await t("BACK"), "⬅️")));

	return finish(interaction, container, status);
};

const errorStatus = async (interaction: Interaction, error: MarketError | "NUMBER") =>
	`❌ ${await createT(interaction, "economy/market")(`ERRORS:${error}`, { max: MAX_LOTS })}`;

const parseNumber = (text: string) => (/^\d+$/.test(text.replace(/\s/g, "")) ? Number(text.replace(/\s/g, "")) : NaN);

/** Null when the form was closed */
const askInModal = async (
	interaction: MenuActionItemInteraction | StringSelectMenuInteraction,
	title: string,
	labels: LabelBuilder[],
) => {
	// Each click gets its own modal id, so an older modal can't pick up this one's submit
	const modalId = `${MARKET_ID}_MODAL:${interaction.id}`;
	await interaction.showModal(
		new ModalBuilder().setCustomId(modalId).setTitle(shortenString(title, 45)).addLabelComponents(labels),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted?.isFromMessage()) return null;

	await submitted.deferUpdate();

	return submitted;
};

const numberInput = (id: string, label: string, value: number | null) => {
	const input = new TextInputBuilder().setCustomId(id).setStyle(TextInputStyle.Short).setMaxLength(12);
	if (value !== null) input.setValue(String(value));

	return new LabelBuilder().setLabel(label).setTextInputComponent(input);
};

const sell = async (interaction: StringSelectMenuInteraction, page: number) => {
	const [goods] = interaction.values;
	const t = createT(interaction, "economy/market");

	const submitted = await askInModal(interaction, await t("SELL"), [
		new LabelBuilder().setLabel(await t("TYPE")).setStringSelectMenuComponent(
			new StringSelectMenuBuilder().setCustomId("type").addOptions(
				{
					label: await t("TYPE_SALE"),
					description: await t("TYPE_SALE_HINT"),
					value: "sale",
					default: true,
				},
				{ label: await t("TYPE_AUCTION"), description: await t("TYPE_AUCTION_HINT"), value: "auction" },
			),
		),
		numberInput("quantity", await t("QUANTITY"), 1),
		numberInput("price", await t("LOT_PRICE"), null),
	]);
	if (!submitted) return;

	const quantity = parseNumber(submitted.fields.getTextInputValue("quantity"));
	const price = parseNumber(submitted.fields.getTextInputValue("price"));
	if (!isInt(quantity, 1, MAX_PRICE) || !isInt(price, 1, MAX_PRICE))
		return void (await submitted.editReply(
			await renderGoods(submitted, page, await errorStatus(submitted, "NUMBER")),
		));

	const auction = submitted.fields.getStringSelectValues("type")[0] === "auction";
	const lot = await createLot(interaction.guild!, interaction.user.id, { goods, quantity, auction, price });

	await submitted.editReply(
		typeof lot === "string"
			? await renderGoods(submitted, page, await errorStatus(submitted, lot))
			: await renderLots(submitted, "mine", 0, `✅ ${await t("CREATED")}`),
	);
};

const finishBid = async (
	interaction: MenuActionItemInteraction | ModalSubmitInteraction,
	id: string,
	amount: number,
) => {
	const result = isInt(amount, 1, Number.MAX_SAFE_INTEGER)
		? await placeBid(interaction.guild!, interaction.user.id, id, amount)
		: "NUMBER";
	if (typeof result === "string") return errorStatus(interaction, result);

	return `✅ ${await createT(interaction, "economy/market")("BID_PLACED")}`;
};

const customBid = async (interaction: MenuActionItemInteraction, id: string, view: View, page: number) => {
	const lot = await getLot(interaction.guildId!, id);
	if (!lot)
		return void (await interaction.update(
			await renderLots(interaction, view, page, await errorStatus(interaction, "GONE")),
		));

	const t = createT(interaction, "economy/market");
	const submitted = await askInModal(interaction, await t("CUSTOM_BID"), [
		numberInput("bid", await t("YOUR_BID"), minBid(lot)),
	]);
	if (!submitted) return;

	const status = await finishBid(submitted, id, parseNumber(submitted.fields.getTextInputValue("bid")));
	await submitted.editReply(await renderLots(submitted, view, page, status));
};

const buy = async (interaction: MenuActionItemInteraction, id: string) => {
	const lot = await buyLot(interaction.guild!, interaction.user.id, id);
	if (typeof lot === "string") return errorStatus(interaction, lot);

	const item = await lotName(interaction, lot);
	return `✅ ${await createT(interaction, "economy/market")("BOUGHT", { item })}`;
};

const cancel = async (interaction: MenuActionItemInteraction, id: string) => {
	const t = createT(interaction, "economy/market");

	return (await cancelLot(interaction.guild!, interaction.user.id, id))
		? `✅ ${await t("CANCELLED")}`
		: `❌ ${await t("ERRORS:HAS_BID")}`;
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	await interaction.editReply(await renderLots(interaction, "all"));
};

componentRouter.register(GOODS_SELECT_ID, async interaction => {
	if (!interaction.isStringSelectMenu()) return;

	await sell(interaction, Number(interaction.customId.split(":")[1]) || 0);
});

componentRouter.register(MARKET_ID, async interaction => {
	if (!interaction.isButton() && !interaction.isMenuActionItem()) return;

	const [, action, ...args] = interaction.customId.split(":");

	if (interaction.isButton()) {
		await interaction.deferUpdate();

		// "page:<number>" comes after the view, a plain view opens its first page
		const page = Number(args[1]) || 0;
		return void (await interaction.editReply(
			action === "goods"
				? await renderGoods(interaction, page)
				: await renderLots(interaction, toView(action), page),
		));
	}

	const [id, viewText, pageText, amount] = args;
	const view = toView(viewText);
	const page = Number(pageText) || 0;

	// A modal has to be the first response to the click
	if (action === "bid") return customBid(interaction, id, view, page);

	await interaction.deferUpdate();

	let status: string | undefined;
	if (action === "buy") status = await buy(interaction, id);
	if (action === "minbid") status = await finishBid(interaction, id, Number(amount));
	if (action === "cancel") status = await cancel(interaction, id);

	await interaction.editReply(await renderLots(interaction, view, page, status));
});
