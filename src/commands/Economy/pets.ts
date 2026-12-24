import { cooldownTime, formatCredits } from "@/helpers/economy/economy.js";
import { getLocalizedDesc, progressBar, translateContext } from "@/helpers/functions.js";
import {
	buyPet,
	cleanPetName,
	currentPet,
	feedPet,
	feedPrice,
	findPet,
	isFull,
	isPet,
	MAX_PET_NAME,
	OwnedPet,
	PET_IDS,
	petBonuses,
	PetId,
	petLabel,
	PETS,
	renamePet,
	satiety,
	switchPet,
} from "@/helpers/economy/pets.js";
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
	LabelBuilder,
	MessageFlags,
	ModalBuilder,
	StringSelectMenuBuilder,
	TextInputBuilder,
	TextInputStyle,
} from "discord.js";

const client = useClient();

const PET_ID = "ECO_PET";
const PET_SELECT_ID = "ECO_PET_SELECT";
const MODAL_TIMEOUT = 5 * 60 * 1000;

export const data: CommandData = {
	name: "pets",
	...getLocalizedDesc("economy/pets:DESCRIPTION"),
	// eslint-disable-next-line camelcase
	integration_types: [ApplicationIntegrationType.GuildInstall],
	contexts: [InteractionContextType.Guild],
	options: [],
};

const t = (interaction: Interaction, key: string, args?: Record<string, unknown>) =>
	translateContext(interaction, `economy/pets:${key}`, args);

const getMember = (interaction: Interaction) => client.getMemberData(interaction.guildId!, interaction.user.id);

const describeBonuses = async (interaction: Interaction, id: PetId) =>
	(await Promise.all(petBonuses(id).map(([type, percent]) => t(interaction, `BONUSES:${type}`, { percent })))).join(
		", ",
	);

const finish = async (
	interaction: Interaction,
	container: ReturnType<typeof createContainer>,
	money: number,
	status?: string,
) => {
	if (status) container.addSeparatorComponents(createSeparator()).addTextDisplayComponents(createText(status));

	const cash = await t(interaction, "CASH", { credits: await formatCredits(interaction, money) });

	return containerMessage(container.addTextDisplayComponents(createText(`-# ${cash}`)));
};

const renderList = async (interaction: Interaction, status?: string) => {
	const memberData = await getMember(interaction);
	const active = currentPet(memberData)?.kind;

	const pets = await Promise.all(
		PET_IDS.map(async id => {
			const { emoji, price, level } = PETS[id];
			const owned = findPet(memberData, id);

			let state = await t(interaction, id === active ? "ACTIVE" : "OWNED");
			if (!owned) state = await formatCredits(interaction, price);
			if (!owned && memberData.level < level) state += `, ${await t(interaction, "LEVEL", { level })}`;

			return {
				id,
				emoji,
				name: owned?.name ?? (await t(interaction, `NAMES:${id}`)),
				bonuses: await describeBonuses(interaction, id),
				state,
			};
		}),
	);

	const container = createContainer()
		.addTextDisplayComponents(
			createText(`## 🐾 ${await t(interaction, "TITLE")}\n-# ${await t(interaction, "HINT")}`),
		)
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(
			createText(pets.map(pet => `${pet.emoji} **${pet.name}** | ${pet.state}\n-# ${pet.bonuses}`).join("\n")),
		)
		.addActionRowComponents(
			new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
				new StringSelectMenuBuilder()
					.setCustomId(PET_SELECT_ID)
					.setPlaceholder(await t(interaction, "SELECT"))
					.addOptions(
						pets.map(pet => ({
							label: pet.name,
							description: pet.state.replace(/\*/g, ""),
							value: pet.id,
							emoji: pet.emoji,
						})),
					),
			),
		);

	return finish(interaction, container, memberData.money, status);
};

const renderOffer = async (interaction: Interaction, id: PetId, status?: string) => {
	const memberData = await getMember(interaction);
	const { emoji, price, level, food } = PETS[id];

	const details = [
		await t(interaction, "PRICE", { credits: await formatCredits(interaction, price) }),
		await t(interaction, "BONUS", { bonus: await describeBonuses(interaction, id) }),
		await t(interaction, "FOOD", { credits: await formatCredits(interaction, food) }),
		level > 0 && (await t(interaction, "LEVEL_NOW", { level, current: memberData.level })),
	].filter(Boolean);

	const container = createContainer()
		.addTextDisplayComponents(createText(`## ${emoji} ${await t(interaction, `NAMES:${id}`)}`))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(details.join("\n")))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(`${PET_ID}:buy:${id}`)
					.setLabel(await t(interaction, "BUY"))
					.setEmoji("🛒")
					.setStyle(ButtonStyle.Success)
					.setDisabled(memberData.level < level),
				new ButtonBuilder()
					.setCustomId(`${PET_ID}:list`)
					.setLabel(await t(interaction, "BACK"))
					.setEmoji("⬅️")
					.setStyle(ButtonStyle.Secondary),
			),
		);

	return finish(interaction, container, memberData.money, status);
};

const renderPet = async (interaction: Interaction, pet: OwnedPet, money: number, status?: string) => {
	const share = satiety(pet);

	const details = [
		`${progressBar(share)} ${await t(interaction, "SATIETY", { percent: Math.round(share * 100) })}`,
		share
			? await t(interaction, "HUNGRY_AT", { time: cooldownTime(pet.fedUntil) })
			: await t(interaction, "HUNGRY_NOW"),
		await t(interaction, "BONUS", { bonus: await describeBonuses(interaction, pet.kind) }),
	];

	const title = `## ${await petLabel(interaction, pet)}`;
	const kind = pet.name && `-# ${await t(interaction, `NAMES:${pet.kind}`)}`;

	const container = createContainer()
		.addTextDisplayComponents(createText([title, kind].filter(Boolean).join("\n")))
		.addSeparatorComponents(createSeparator())
		.addTextDisplayComponents(createText(details.join("\n")))
		.addActionRowComponents(
			new ActionRowBuilder<ButtonBuilder>().addComponents(
				new ButtonBuilder()
					.setCustomId(`${PET_ID}:feed:${pet.kind}`)
					.setLabel(
						isFull(pet)
							? await t(interaction, "FULL")
							: await t(interaction, "FEED", { price: feedPrice(pet) }),
					)
					.setEmoji("🍖")
					.setStyle(ButtonStyle.Success)
					.setDisabled(isFull(pet)),
				new ButtonBuilder()
					.setCustomId(`${PET_ID}:rename:${pet.kind}`)
					.setLabel(await t(interaction, "RENAME"))
					.setEmoji("✏️")
					.setStyle(ButtonStyle.Secondary),
				new ButtonBuilder()
					.setCustomId(`${PET_ID}:list`)
					.setLabel(await t(interaction, "OTHERS"))
					.setEmoji("🐾")
					.setStyle(ButtonStyle.Secondary),
			),
		);

	return finish(interaction, container, money, status);
};

const renderCurrent = async (interaction: Interaction, status?: string) => {
	const memberData = await getMember(interaction);
	const pet = currentPet(memberData);

	return pet ? renderPet(interaction, pet, memberData.money, status) : renderList(interaction, status);
};

const buy = async (interaction: ButtonInteraction, id: PetId) => {
	const memberData = await getMember(interaction);
	// Already bought, for example in another copy of this message
	if (findPet(memberData, id)) return renderList(interaction);

	const pet = await t(interaction, `NAMES:${id}`);
	if (await buyPet(memberData, id, await t(interaction, "TRANSACTION_BUY", { pet })))
		return renderCurrent(interaction, `✅ ${await t(interaction, "BOUGHT")}`);

	const credits = await formatCredits(interaction, PETS[id].price);
	return renderOffer(interaction, id, `❌ ${await t(interaction, "NOT_ENOUGH", { credits })}`);
};

const feed = async (interaction: ButtonInteraction, id: PetId) => {
	const memberData = await getMember(interaction);
	const pet = findPet(memberData, id);
	if (!pet || isFull(pet)) return renderCurrent(interaction);

	const price = feedPrice(pet);
	const name = await t(interaction, `NAMES:${id}`);
	const fed = await feedPet(memberData, pet, price, await t(interaction, "TRANSACTION_FEED", { pet: name }));

	const credits = await formatCredits(interaction, price);
	return renderCurrent(
		interaction,
		fed
			? `✅ ${await t(interaction, "FED", { credits })}`
			: `❌ ${await t(interaction, "NOT_ENOUGH", { credits })}`,
	);
};

const rename = async (interaction: ButtonInteraction, id: PetId) => {
	const pet = findPet(await getMember(interaction), id);
	if (!pet) return void (await interaction.update(await renderList(interaction)));

	// Each click gets its own modal id, so an older modal can't pick up this one's submit
	const modalId = `${PET_ID}_MODAL:${interaction.id}`;

	await interaction.showModal(
		new ModalBuilder()
			.setCustomId(modalId)
			.setTitle(await t(interaction, "RENAME"))
			.addLabelComponents(
				new LabelBuilder()
					.setLabel(await t(interaction, "NAME"))
					.setDescription(await t(interaction, "NAME_HINT"))
					.setTextInputComponent(
						new TextInputBuilder()
							.setCustomId("name")
							.setStyle(TextInputStyle.Short)
							.setMaxLength(MAX_PET_NAME)
							.setRequired(false)
							.setValue(pet.name ?? ""),
					),
			),
	);

	const submitted = await interaction
		.awaitModalSubmit({ time: MODAL_TIMEOUT, filter: i => i.customId === modalId })
		.catch(() => null);
	if (!submitted?.isFromMessage()) return;

	await renamePet(await getMember(interaction), id, cleanPetName(submitted.fields.getTextInputValue("name")));
	await submitted.update(await renderCurrent(interaction));
};

export const run = async ({ interaction }: SlashCommandProps) => {
	await interaction.deferReply({ flags: MessageFlags.Ephemeral });

	await interaction.editReply(await renderCurrent(interaction));
};

componentRouter.register(PET_SELECT_ID, async interaction => {
	if (!interaction.isStringSelectMenu()) return;

	const [id] = interaction.values;
	if (!isPet(id)) return;

	await interaction.deferUpdate();

	const memberData = await getMember(interaction);
	if (!findPet(memberData, id)) return void (await interaction.editReply(await renderOffer(interaction, id)));

	await switchPet(memberData, id);
	await interaction.editReply(await renderCurrent(interaction));
});

componentRouter.register(PET_ID, async interaction => {
	if (!interaction.isButton()) return;

	const [, action, id] = interaction.customId.split(":");

	// A modal has to be the first response to the click
	if (action === "rename" && isPet(id)) return rename(interaction, id);

	await interaction.deferUpdate();

	if (action === "buy" && isPet(id)) return void (await interaction.editReply(await buy(interaction, id)));
	if (action === "feed" && isPet(id)) return void (await interaction.editReply(await feed(interaction, id)));

	await interaction.editReply(await renderList(interaction));
});
