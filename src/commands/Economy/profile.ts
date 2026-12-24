import { renderBankPanel } from "@/commands/Economy/bank.js";
import { cooldownTime, formatCredits, getGlobalCredits, getRanks, giveRep } from "@/helpers/economy/economy.js";
import {
	createT,
	editReplyError,
	getLocale,
	getLocalizedDesc,
	getXpForNextLevel,
	progressBar,
} from "@/helpers/functions.js";
import { currentJob } from "@/helpers/economy/jobs.js";
import { currentPet, petLabel } from "@/helpers/economy/pets.js";
import { getStyle, renderCard } from "@/helpers/profile/style.js";
import { TITLES } from "@/helpers/profile/titles.js";
import { createCardGallery, renderStylePanel } from "@/helpers/profile/style-panel.js";
import { activeEffects, EFFECT_EMOJI, getShopItems, itemLabel } from "@/helpers/economy/shop.js";
import { CommandData, SlashCommandProps } from "@/types.js";
import { componentRouter } from "@/utils/component-router.js";
import {
	addTextWithThumbnail,
	containerMessage,
	createContainer,
	createSeparator,
	createText,
} from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ApplicationCommandOptionType,
	ApplicationIntegrationType,
	ButtonBuilder,
	ButtonStyle,
	HexColorString,
	Interaction,
	InteractionContextType,
	MessageFlags,
	User,
} from "discord.js";

const client = useClient();

const PROFILE_ID = "ECO_PROFILE";

export const data: CommandData = {
	name: "profile",
	...getLocalizedDesc("economy/profile:DESCRIPTION"),
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [
		{
			name: "user",
			...getLocalizedDesc("common:USER"),
			type: ApplicationCommandOptionType.User,
		},
	],
};

const renderProfile = async (interaction: Interaction, user: User) => {
	const t = createT(interaction, "economy/profile");

	const [memberData, userData, globalCredits, shopItems, ranks] = await Promise.all([
		client.getMemberData(interaction.guildId!, user.id),
		client.getUserData(user.id),
		getGlobalCredits(user.id),
		getShopItems(interaction.guildId!),
		getRanks(interaction.guild!, user.id),
	]);

	const member = await interaction.guild!.members.fetch(user.id).catch(() => null);
	const name = member?.displayName ?? user.displayName;
	const neededXp = getXpForNextLevel(memberData.level);

	const style = getStyle(memberData);
	const card = style.background ? createCardGallery(await renderCard(interaction, user, memberData, style)) : null;
	// The picture shows the title itself
	const title =
		!card && style.title && `**${TITLES[style.title].emoji} ${await t(`economy/card:TITLES:${style.title}`)}**`;

	const header = [`## ${name}`, title, userData.bio && `*${userData.bio}*`, `-# ${user.toString()}`].filter(Boolean);

	const job = currentJob(memberData);
	const pet = currentPet(memberData);

	const economy = [
		await t("CREDITS", { credits: await formatCredits(interaction, memberData.money) }),
		await t("BANK", { credits: await formatCredits(interaction, memberData.bank) }),
		await t("GLOBAL", { credits: await formatCredits(interaction, globalCredits) }),
		ranks && (await t("RANK", { credits: ranks.credits, level: ranks.level, total: ranks.total })),
		job !== "none" && (await t("JOB", { job: await t(`economy/jobs:NAMES:${job}`) })),
		pet && (await t("PET", { pet: await petLabel(interaction, pet) })),
		memberData.dailyStreak > 1 && (await t("STREAK", { streak: memberData.dailyStreak })),
	].filter(Boolean);

	const level = await t("LEVEL", { level: memberData.level });
	const xp = await t("XP", { xp: memberData.exp, totalXp: neededXp });
	const reputation = await t("REPUTATION", { rep: userData.rep });
	// The picture already shows the level and the experience
	const progress = style.background
		? [reputation]
		: [level, `${progressBar(memberData.exp / neededXp)} ${xp}`, reputation];

	const shopById = new Map(shopItems.map(item => [item._id.toString(), item]));
	const collectibles = memberData.inventory
		.map(entry => ({ item: shopById.get(entry.item.toString()), quantity: entry.quantity }))
		.filter(entry => entry.item?.type === "item" && entry.quantity > 0)
		.map(({ item, quantity }) => `${itemLabel(item!)}${quantity > 1 ? ` x${quantity}` : ""}`);
	const effects = await Promise.all(
		activeEffects(memberData).map(
			async ({ effect, until }) =>
				`${EFFECT_EMOJI[effect]} ${await t(`economy/shop:EFFECTS:${effect}`)} ${cooldownTime(until)}`,
		),
	);

	const extras = [
		collectibles.length && (await t("ITEMS", { items: collectibles.join(", ") })),
		effects.length && (await t("EFFECTS", { effects: effects.join(", ") })),
	].filter(Boolean);

	const notDefined = await t("common:NOT_DEFINED");
	const dates = [
		await t("BIRTHDATE", {
			birthdate: userData.birthdate ? await formatBirthdate(interaction.guildId!, userData) : notDefined,
		}),
		await t("REGISTERED", { date: `<t:${Math.floor(memberData.registeredAt / 1000)}:D>` }),
	];

	const container = createContainer((style.color as HexColorString | null) ?? undefined);

	// The picture already has the avatar
	if (card) container.addMediaGalleryComponents(card.gallery);
	addTextWithThumbnail(container, header.join("\n"), card ? null : user.displayAvatarURL({ size: 256 }))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(economy.join("\n")))
		.addSeparatorComponents(createSeparator(false))
		.addTextDisplayComponents(createText(progress.join("\n")))
		.addSeparatorComponents(createSeparator(false));

	if (extras.length)
		container
			.addTextDisplayComponents(createText(extras.join("\n")))
			.addSeparatorComponents(createSeparator(false));

	container.addTextDisplayComponents(createText(`-# ${dates.join(" | ")}`));

	const own = user.id === interaction.user.id;
	const buttons = [
		new ButtonBuilder()
			.setCustomId(`${PROFILE_ID}:${own ? "bank" : "rep"}:${user.id}`)
			.setLabel(await t(own ? "economy/bank:BANK" : "BTN_REP"))
			.setEmoji(own ? "🏦" : "🎩")
			.setStyle(own ? ButtonStyle.Secondary : ButtonStyle.Success),
	];
	if (own)
		buttons.push(
			new ButtonBuilder()
				.setCustomId(`${PROFILE_ID}:style:${user.id}`)
				.setLabel(await t("economy/card:TITLE"))
				.setEmoji("🖼️")
				.setStyle(ButtonStyle.Secondary),
		);

	container.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(buttons));

	return { ...containerMessage(container), files: card?.files ?? [] };
};

// A timestamp tag always shows the year, so a hidden one gets plain day and month in the server's language
const formatBirthdate = async (guildId: string, userData: { birthdate: number | null; hideAge?: boolean }) => {
	if (!userData.hideAge) return `<t:${Math.floor(userData.birthdate! / 1000)}:D>`;

	return new Intl.DateTimeFormat(await getLocale(guildId), { day: "numeric", month: "long" }).format(
		userData.birthdate!,
	);
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply();

	const user = interaction.options.getUser("user") || interaction.user;
	if (user.bot) return editReplyError(interaction, "misc:BOT_USER");

	await interaction.editReply(await renderProfile(interaction, user));
};

componentRouter.register(PROFILE_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, action, userId] = interaction.customId.split(":");
	const ephemeral = async (content: string) =>
		void (await interaction.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } }));

	const t = createT(interaction, "economy/profile");
	if (action === "bank") {
		if (interaction.user.id !== userId) return ephemeral(await t("economy/bank:NOT_YOURS"));

		await interaction.reply({
			...(await renderBankPanel(interaction, interaction.user)),
			flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
		});
		return;
	}

	if (action === "style") {
		if (interaction.user.id !== userId) return ephemeral(await t("economy/card:NOT_YOURS"));

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		await interaction.editReply(await renderStylePanel(interaction));
		return;
	}

	if (action !== "rep") return;
	if (interaction.user.id === userId) return ephemeral(await t("misc:CANT_YOURSELF"));

	const { given, until } = await giveRep(interaction.user.id, userId);
	if (!given) return ephemeral(await t("economy/rep:COOLDOWN", { time: cooldownTime(until) }));

	const target = await client.users.fetch(userId);

	// The profile was opened by someone else, so the rep button stays and the numbers refresh
	const profile = await renderProfile(interaction, target);
	await interaction.message.edit({ ...profile, attachments: [] }).catch(() => {});
	await ephemeral(await t("economy/rep:SUCCESS", { user: target.toString() }));
});
