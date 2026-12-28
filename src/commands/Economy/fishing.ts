import { cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import {
	BAIT_IDS,
	BAITS,
	FISH,
	FISH_IDS,
	FishId,
	isBait,
	isPaidBait,
	PAID_BAITS,
	PaidBait,
	RARITIES,
	RARITY_IDS,
	RODS,
} from "@/helpers/economy/fish.js";
import {
	BAIT_PACK,
	baitPrice,
	basket,
	buyBait,
	buyRod,
	castLine,
	catchFish,
	chooseBait,
	currentBait,
	currentRod,
	nextRod,
	sellFish,
} from "@/helpers/economy/fishing.js";
import { createT, getLocalizedDesc, randomNum } from "@/helpers/functions.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	Interaction,
	InteractionContextType,
	MessageFlags,
	StringSelectMenuBuilder,
} from "discord.js";
import { setTimeout as sleep } from "node:timers/promises";

const client = useClient();

const FISHING_ID = "ECO_FISHING";
const BAIT_SELECT_ID = "ECO_FISHING_BAIT";
const BITE_DELAY: [min: number, max: number] = [3000, 9000];
const HOOK_TIME = 5000;

type Cast = { luck: number; biting: boolean };

/** Lines in the water now, by server and member */
const casts = new Map<string, Cast>();

const castKey = (interaction: Interaction) => `${interaction.guildId}:${interaction.user.id}`;

export const data: CommandData = {
	name: "fishing",
	...getLocalizedDesc("economy/fishing:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

const getMember = (interaction: Interaction) => client.getMemberData(interaction.guildId!, interaction.user.id);

const button = (action: string, label: string, emoji: string, style = ButtonStyle.Secondary) =>
	new ButtonBuilder().setCustomId(`${FISHING_ID}:${action}`).setLabel(label).setEmoji(emoji).setStyle(style);

const row = (...buttons: ButtonBuilder[]) => new ActionRowBuilder<ButtonBuilder>().addComponents(buttons);

const finish = async (
	interaction: Interaction,
	container: ReturnType<typeof createContainer>,
	money: number,
	status?: string,
) => {
	if (status) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(status));

	const t = createT(interaction, "economy/fishing");
	const cash = await t("CASH", { credits: await formatCredits(interaction, money) });

	return containerMessage(container.addTextDisplayComponents(createText(`-# ${cash}`)));
};

const renderHome = async (interaction: Interaction, status?: string) => {
	const memberData = await getMember(interaction);
	const rod = currentRod(memberData);
	const bait = currentBait(memberData);
	const { count, price } = basket(memberData);

	const t = createT(interaction, "economy/fishing");
	const baits = await Promise.all(
		BAIT_IDS.filter(id => id === "bread" || memberData.fishing.baits[id] > 0).map(async id => ({
			label: await t(`BAITS:${id}`),
			description: id === "bread" ? await t("ENDLESS") : await t("LEFT", { count: memberData.fishing.baits[id] }),
			value: id,
			emoji: BAITS[id].emoji,
			default: id === bait,
		})),
	);

	const details = [
		await t("ROD", { rod: `${RODS[rod].emoji} ${await t(`RODS:${rod}`)}` }),
		count ? await t("BASKET", { count, credits: await formatCredits(interaction, price) }) : await t("EMPTY"),
	];
	if (memberData.cooldowns.fishing > Date.now())
		details.push(await t("NEXT_CAST", { time: cooldownTime(memberData.cooldowns.fishing) }));

	const container = createContainer()
		.addTextDisplayComponents(createText(`## 🎣 ${await t("TITLE")}\n-# ${await t("HINT")}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(details.join("\n")))
		.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder().setCustomId(BAIT_SELECT_ID).addOptions(baits),
			),
		)
		.addActionRowComponents(
			row(
				button("cast", await t("CAST"), "🎣", ButtonStyle.Success),
				button("sell", await t("SELL"), "💰").setDisabled(!count),
				button("collection", await t("COLLECTION"), "📖"),
				button("shop", await t("SHOP"), "🛒"),
			),
		);

	return finish(interaction, container, memberData.money, status);
};

const renderShop = async (interaction: Interaction, status?: string) => {
	const memberData = await getMember(interaction);
	const rod = nextRod(memberData);

	const t = createT(interaction, "economy/fishing");
	const lines = await Promise.all(
		PAID_BAITS.map(async id => {
			const price = await formatCredits(interaction, baitPrice(id));
			const left = await t("LEFT", { count: memberData.fishing.baits[id] });

			return `${BAITS[id].emoji} **${await t(`BAITS:${id}`)}** x${BAIT_PACK} | ${price}\n-# ${left}`;
		}),
	);
	lines.unshift(
		rod
			? `${RODS[rod].emoji} **${await t(`RODS:${rod}`)}** | ${await formatCredits(interaction, RODS[rod].price)}`
			: await t("BEST_ROD"),
	);

	const buttons = await Promise.all(
		PAID_BAITS.map(async id => button(`bait:${id}`, await t(`BAITS:${id}`), BAITS[id].emoji)),
	);
	if (rod) buttons.unshift(button(`rod:${rod}`, await t(`RODS:${rod}`), RODS[rod].emoji));

	const container = createContainer()
		.addTextDisplayComponents(createText(`## 🛒 ${await t("SHOP")}\n-# ${await t("SHOP_HINT")}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(lines.join("\n")))
		.addActionRowComponents(row(...buttons, button("home", await t("BACK"), "⬅️")));

	return finish(interaction, container, memberData.money, status);
};

const renderCollection = async (interaction: Interaction) => {
	const memberData = await getMember(interaction);
	const caught = new Map(memberData.fish.filter(entry => entry.caught > 0).map(entry => [entry.kind, entry]));

	const t = createT(interaction, "economy/fishing");
	const describe = async (id: FishId) => {
		const entry = caught.get(id);
		if (!entry) return "❔ ???";

		const best = await t("BEST", { weight: await formatWeight(interaction, entry.best) });
		return `${FISH[id].emoji} **${await t(`FISH:${id}`)}** x${entry.caught} | ${best}`;
	};

	const groups = await Promise.all(
		RARITY_IDS.map(async rarity => {
			const kinds = FISH_IDS.filter(id => FISH[id].rarity === rarity);
			const lines = await Promise.all(kinds.map(describe));

			return `${RARITIES[rarity].emoji} **${await t(`RARITIES:${rarity}`)}**\n${lines.join("\n")}`;
		}),
	);

	const found = FISH_IDS.filter(id => caught.has(id)).length;
	const progress = await t("FOUND", { found, total: FISH_IDS.length });
	const container = createContainer()
		.addTextDisplayComponents(createText(`## 📖 ${await t("COLLECTION")}\n-# ${progress}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(groups.join("\n\n")))
		.addActionRowComponents(row(button("home", await t("BACK"), "⬅️")));

	return containerMessage(container);
};

const formatWeight = (interaction: Interaction, grams: number) =>
	createT(interaction, "economy/fishing")("KG", {
		kg: (grams / 1000).toLocaleString(interaction.guildLocale ?? "en-US", { maximumFractionDigits: 2 }),
	});

const renderWater = async (interaction: Interaction, biting: boolean) => {
	const t = createT(interaction, "economy/fishing");
	const text = biting ? `## ❗ ${await t("BITE")}` : `## 🌊 ${await t("WAITING")}\n-# ${await t("WAITING_HINT")}`;

	return containerMessage(
		createContainer()
			.addTextDisplayComponents(createText(text))
			.addActionRowComponents(
				row(button("hook", await t("HOOK"), "🎣", biting ? ButtonStyle.Success : ButtonStyle.Secondary)),
			),
	);
};

const cast = async (interaction: ButtonInteraction) => {
	const luck = await castLine(await getMember(interaction));
	if (!luck) return void (await interaction.editReply(await renderHome(interaction)));

	const key = castKey(interaction);
	const line: Cast = { luck, biting: false };
	casts.set(key, line);

	try {
		await interaction.editReply(await renderWater(interaction, false));
		await sleep(randomNum(...BITE_DELAY));
		if (casts.get(key) !== line) return;

		const bite = await renderWater(interaction, true);
		line.biting = true;
		await interaction.editReply(bite);
		await sleep(HOOK_TIME);
		if (casts.get(key) !== line) return;

		casts.delete(key);
		const t = createT(interaction, "economy/fishing");
		await interaction.editReply(await renderHome(interaction, `💨 ${await t("GOT_AWAY")}`));
	} finally {
		if (casts.get(key) === line) casts.delete(key);
	}
};

const hook = async (interaction: ButtonInteraction) => {
	const key = castKey(interaction);
	const line = casts.get(key);
	casts.delete(key);
	if (!line) return renderHome(interaction);

	const t = createT(interaction, "economy/fishing");
	if (!line.biting) return renderHome(interaction, `💨 ${await t("TOO_EARLY")}`);

	const { kind, grams, isNew, isRecord } = await catchFish(await getMember(interaction), line.luck);
	const { emoji, rarity } = FISH[kind];
	const lines = [
		`${emoji} **${await t(`FISH:${kind}`)}**, ${await formatWeight(interaction, grams)}`,
		`${RARITIES[rarity].emoji} ${await t(`RARITIES:${rarity}`)}`,
		isNew && `🆕 ${await t("NEW")}`,
		isRecord && `🏆 ${await t("RECORD")}`,
	];

	return renderHome(interaction, lines.filter(Boolean).join("\n"));
};

const sell = async (interaction: ButtonInteraction) => {
	const t = createT(interaction, "economy/fishing");
	const price = await sellFish(await getMember(interaction), await t("TRANSACTION_SELL"));
	if (!price) return renderHome(interaction);

	return renderHome(interaction, `✅ ${await t("SOLD", { credits: await formatCredits(interaction, price) })}`);
};

const purchaseStatus = async (interaction: ButtonInteraction, bought: boolean, name: string, price: number) => {
	const t = createT(interaction, "economy/fishing");

	return bought
		? `✅ ${await t("BOUGHT", { name })}`
		: `❌ ${await t("NOT_ENOUGH", { credits: await formatCredits(interaction, price) })}`;
};

const purchaseRod = async (interaction: ButtonInteraction, id: string) => {
	const memberData = await getMember(interaction);
	const rod = nextRod(memberData);
	// Already bought, for example in another copy of this message
	if (!rod || rod !== id) return renderShop(interaction);

	const name = await createT(interaction, "economy/fishing")(`RODS:${rod}`);
	const bought = await buyRod(memberData, rod, name);

	return renderShop(interaction, await purchaseStatus(interaction, bought, name, RODS[rod].price));
};

const purchaseBait = async (interaction: ButtonInteraction, id: PaidBait) => {
	const name = `${await createT(interaction, "economy/fishing")(`BAITS:${id}`)} x${BAIT_PACK}`;
	const bought = await buyBait(await getMember(interaction), id, name);

	return renderShop(interaction, await purchaseStatus(interaction, bought, name, baitPrice(id)));
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	await interaction.editReply(await renderHome(interaction));
};

componentRouter.register(BAIT_SELECT_ID, async interaction => {
	if (!interaction.isStringSelectMenu()) return;

	const [id] = interaction.values;
	if (!isBait(id)) return;

	await interaction.deferUpdate();
	await chooseBait(await getMember(interaction), id);
	await interaction.editReply(await renderHome(interaction));
});

componentRouter.register(FISHING_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, action, id] = interaction.customId.split(":");
	await interaction.deferUpdate();

	if (action === "cast") return cast(interaction);
	if (action === "hook") return void (await interaction.editReply(await hook(interaction)));
	if (action === "sell") return void (await interaction.editReply(await sell(interaction)));
	if (action === "shop") return void (await interaction.editReply(await renderShop(interaction)));
	if (action === "collection") return void (await interaction.editReply(await renderCollection(interaction)));
	if (action === "rod") return void (await interaction.editReply(await purchaseRod(interaction, id)));
	if (action === "bait" && isPaidBait(id))
		return void (await interaction.editReply(await purchaseBait(interaction, id)));

	await interaction.editReply(await renderHome(interaction));
});
