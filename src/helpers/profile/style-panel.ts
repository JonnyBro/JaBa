import { formatCredits } from "@/helpers/economy/economy.js";
import { createT } from "@/helpers/functions.js";
import { BACKGROUND_IDS, BACKGROUNDS } from "@/helpers/profile/backgrounds.js";
import { FRAME_IDS, FRAMES } from "@/helpers/profile/card.js";
import {
	applyStyle,
	CardStyle,
	COLOR_PRICE,
	defaultColor,
	getStyle,
	isBackground,
	isColor,
	isFrame,
	ownsBackground,
	ownsColor,
	ownsFrame,
	renderCard,
	stylePrice,
} from "@/helpers/profile/style.js";
import {
	isTitle,
	isTitleLocked,
	loadTitles,
	ownsTitle,
	TITLE_IDS,
	TitleId,
	titleProgress,
	TITLES,
} from "@/helpers/profile/titles.js";
import { componentRouter } from "@/utils/component-router.js";
import { containerMessage, createContainer, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	AttachmentBuilder,
	ButtonBuilder,
	ButtonInteraction,
	ButtonStyle,
	ColorPickerBuilder,
	HexColorString,
	Interaction,
	LabelBuilder,
	MediaGalleryBuilder,
	MediaGalleryItemBuilder,
	ModalBuilder,
	StringSelectMenuBuilder,
} from "discord.js";

const STYLE_ID = "ECO_CARD";
const NONE = "none";
const CARD_FILE = "profile.webp";
const MODAL_TIMEOUT = 5 * 60 * 1000;

/** The picture and the component that shows it. */
export const createCardGallery = (image: Buffer) => ({
	files: [new AttachmentBuilder(image, { name: CARD_FILE })],
	gallery: new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(`attachment://${CARD_FILE}`)),
});

// The style being tried on lives in the ids, so nothing is stored until it's bought
const serialize = ({ background, frame, color, title }: CardStyle) =>
	[background ?? NONE, frame, color ?? NONE, title ?? NONE].join(":");

const parse = ([background, frame, color, title]: string[]): CardStyle => ({
	background: isBackground(background) ? background : null,
	frame: isFrame(frame) ? frame : "none",
	color: isColor(color) ? color : null,
	title: isTitle(title) ? title : null,
});

export const renderStylePanel = async (interaction: Interaction, tried?: CardStyle, status?: string) => {
	const t = createT(interaction, "economy/card");
	const stats = await loadTitles(interaction.guildId!, interaction.user.id);
	const memberData = stats.member;
	const current = getStyle(memberData);
	const style = tried ?? current;
	const state = serialize(style);
	const price = stylePrice(memberData, style);

	const describe = async (isOwned: boolean, cost: number) => {
		if (!cost) return t("FREE");
		return isOwned ? t("OWNED") : (await formatCredits(interaction, cost)).replaceAll("*", "");
	};

	const backgrounds = new StringSelectMenuBuilder().setCustomId(`${STYLE_ID}:background:${state}`).addOptions(
		{ label: await t("NO_PICTURE"), value: NONE, emoji: "🚫", default: !style.background },
		...(await Promise.all(
			BACKGROUND_IDS.map(async id => ({
				label: await t(`BACKGROUNDS:${id}`),
				description: await describe(ownsBackground(memberData, id), BACKGROUNDS[id].price),
				value: id,
				emoji: BACKGROUNDS[id].emoji,
				default: id === style.background,
			})),
		)),
	);
	const frames = new StringSelectMenuBuilder().setCustomId(`${STYLE_ID}:frame:${state}`).addOptions(
		await Promise.all(
			FRAME_IDS.map(async id => ({
				label: await t(`FRAMES:${id}`),
				description: await describe(ownsFrame(memberData, id), FRAMES[id].price),
				value: id,
				emoji: FRAMES[id].emoji,
				default: id === style.frame,
			})),
		),
	);

	const describeTitle = async (id: TitleId) => {
		const progress = titleProgress(stats, id);
		if (!progress) return describe(ownsTitle(memberData, id), TITLES[id].price);
		if (ownsTitle(memberData, id)) return t("EARNED");

		return `🔒 ${await t(`CONDITIONS:${id}`, { target: progress.target })} | ${progress.value}/${progress.target}`;
	};
	const titles = new StringSelectMenuBuilder().setCustomId(`${STYLE_ID}:title:${state}`).addOptions(
		{ label: await t("NO_TITLE"), value: NONE, emoji: "🚫", default: !style.title },
		...(await Promise.all(
			TITLE_IDS.map(async id => ({
				label: await t(`TITLES:${id}`),
				description: await describeTitle(id),
				value: id,
				emoji: TITLES[id].emoji,
				default: id === style.title,
			})),
		)),
	);

	const buttons = [
		new ButtonBuilder()
			.setCustomId(`${STYLE_ID}:color:${state}`)
			.setEmoji("🎨")
			.setLabel(await t("COLOR"))
			.setStyle(ButtonStyle.Secondary),
	];
	const isLocked = isTitleLocked(memberData, style.title);
	if (state !== serialize(current))
		buttons.unshift(
			new ButtonBuilder()
				.setCustomId(`${STYLE_ID}:apply:${state}`)
				.setLabel(
					price
						? await t("BUY", { credits: (await formatCredits(interaction, price)).replaceAll("*", "") })
						: await t("APPLY"),
				)
				.setDisabled(isLocked)
				.setStyle(ButtonStyle.Success),
		);

	const { files, gallery } = createCardGallery(await renderCard(interaction, interaction.user, memberData, style));
	const cash = await t("economy/role:CASH", { credits: await formatCredits(interaction, memberData.money) });
	const hints = [await t("HINT")];
	if (!ownsColor(memberData))
		hints.push(await t("COLOR_HINT", { credits: await formatCredits(interaction, COLOR_PRICE) }));

	const container = createContainer((style.color ?? defaultColor()) as HexColorString)
		.addTextDisplayComponents(createText(`## 🖼️ ${await t("TITLE")}\n${hints.join("\n")}`))
		.addMediaGalleryComponents(gallery)
		.addActionRowComponents<StringSelectMenuBuilder | ButtonBuilder>(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(backgrounds),
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(frames),
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(titles),
			new ActionRowBuilder<ButtonBuilder>().addComponents(buttons),
		);
	if (isLocked) container.addTextDisplayComponents(createText(`🔒 ${await t("TITLE_LOCKED")}`));
	if (status) container.addTextDisplayComponents(createText(status));
	container.addTextDisplayComponents(createText(`-# ${cash}`));

	return { ...containerMessage(container), files };
};

const askColor = async (interaction: ButtonInteraction, style: CardStyle) => {
	const t = createT(interaction, "economy/card");
	// Each click gets its own modal id, so an older modal can't pick up this one's submit
	const modalId = `${STYLE_ID}_MODAL:${interaction.id}`;

	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t("COLOR"))
			.addLabelComponents(
				new LabelBuilder()
					.setLabel(await t("COLOR"))
					.setDescription(await t("COLOR_LABEL"))
					.setColorPickerComponent(
						new ColorPickerBuilder()
							.setCustomId("color")
							.setDefaultColor(parseInt((style.color ?? defaultColor()).slice(1), 16)),
					),
			),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted?.isFromMessage()) return null;

	await submitted.deferUpdate();
	const color = submitted.fields.getPickedColor("color", true);

	return { submitted, color: `#${color.toString(16).padStart(6, "0")}` };
};

componentRouter.register(STYLE_ID, async interaction => {
	if (!interaction.inGuild() || !(interaction.isButton() || interaction.isStringSelectMenu())) return;

	const [, action, ...state] = interaction.customId.split(":");
	const style = parse(state);

	// An empty list drops the old picture, the new one comes in files
	const show = async (target: Pick<ButtonInteraction, "editReply">, tried?: CardStyle, status?: string) =>
		void (await target.editReply({ ...(await renderStylePanel(interaction, tried, status)), attachments: [] }));

	if (interaction.isStringSelectMenu()) {
		await interaction.deferUpdate();
		const [value] = interaction.values;

		if (action === "background")
			return show(interaction, { ...style, background: isBackground(value) ? value : null });
		if (action === "frame" && isFrame(value))
			// A frame can't be seen without a picture
			return show(interaction, { ...style, frame: value, background: style.background ?? "plain" });
		if (action === "title") return show(interaction, { ...style, title: isTitle(value) ? value : null });
		return;
	}
	if (action === "color") {
		const answer = await askColor(interaction, style);
		if (answer) await show(answer.submitted, { ...style, color: answer.color });
		return;
	}
	if (action !== "apply") return;

	await interaction.deferUpdate();
	const t = createT(interaction, "economy/card");
	const memberData = await useClient().getMemberData(interaction.guildId, interaction.user.id);
	const price = stylePrice(memberData, style);

	if (await applyStyle(memberData, style, await t("TRANSACTION")))
		return show(interaction, undefined, `✅ ${await t("APPLIED")}`);

	const credits = await formatCredits(interaction, price);
	await show(interaction, style, `❌ ${await t("economy/role:ERRORS:NOT_ENOUGH", { credits })}`);
});
