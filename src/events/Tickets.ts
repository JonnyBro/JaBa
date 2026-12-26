import checkRestrictions from "@/handlers/command-handler/validations/restrictions.js";
import {
	canCloseTicket,
	closeTicket,
	getTicket,
	getTicketSettings,
	hasTooManyTickets,
	isTicketStaff,
	MAX_OPEN_TICKETS,
	postTicketLog,
} from "@/helpers/community/tickets.js";
import { createT, getUsername, shortenString, translateContext } from "@/helpers/functions.js";
import logger from "@/helpers/logger.js";
import TicketModel from "@/models/TicketModel.js";
import { createContainer, createSeparator, createText } from "@/utils/create-container.js";
import useClient from "@/utils/use-client.js";
import {
	ActionRowBuilder,
	ButtonBuilder,
	ButtonStyle,
	ChannelType,
	GuildMember,
	Interaction,
	MessageFlags,
	ModalBuilder,
	TextInputBuilder,
	TextInputStyle,
	ThreadAutoArchiveDuration,
	UserSelectMenuBuilder,
} from "discord.js";

const ADD_USER_SELECT_ID = "tickets_adduser_select";

export const data = {
	name: "interactionCreate",
	once: false,
};

export async function run(interaction: Interaction) {
	if (!interaction.guild) return;

	const t = createT(interaction, "tickets/ticketsembed");
	if (interaction.isUserSelectMenu() && interaction.customId === ADD_USER_SELECT_ID) {
		const ticket = await getTicket(interaction.channel);
		if (!ticket) return;

		const added: string[] = [];
		const failed: string[] = [];
		for (const user of interaction.users.values()) {
			const ok = !user.bot && (await ticket.thread.members.add(user.id).catch(() => null));
			(ok ? added : failed).push(user.toString());
		}

		const lines = [
			added.length && (await t("tickets/ticket:ADD_DONE", { user: added.join(", ") })),
			failed.length && (await t("tickets/ticket:ADD_FAILED", { user: failed.join(", ") })),
		];

		await interaction.update({ content: lines.filter(Boolean).join("\n"), components: [] });

		return;
	}

	if (!interaction.isButton()) return;
	if (!interaction.customId.includes("tickets_")) return;
	if (!interaction.channel?.isTextBased()) return;
	if (interaction.channel.isDMBased()) return;
	if (await checkRestrictions({ interaction, client: useClient() })) return;

	switch (interaction.customId) {
		case "tickets_create": {
			if (
				interaction.channel.type !== ChannelType.GuildText &&
				interaction.channel.type !== ChannelType.GuildAnnouncement
			)
				return;

			if (await hasTooManyTickets(interaction.guild, interaction.user.id)) {
				await interaction.reply({
					content: await t("TOO_MANY", { max: MAX_OPEN_TICKETS }),
					flags: MessageFlags.Ephemeral,
				});
				break;
			}

			const modalSubject = new TextInputBuilder()
				.setCustomId("tickets_modal_subject")
				.setLabel(await t("MODAL_SUBJECT_TITLE"))
				.setStyle(TextInputStyle.Short)
				.setRequired(true)
				.setMinLength(3)
				.setMaxLength(100);
			const modalInput = new TextInputBuilder()
				.setCustomId("tickets_modal_input")
				.setLabel(await t("MODAL_INPUT_TITLE"))
				.setStyle(TextInputStyle.Paragraph)
				.setRequired(true)
				.setMinLength(3)
				.setMaxLength(500);

			const modalRow1 = new ActionRowBuilder<TextInputBuilder>().addComponents(modalSubject);
			const modalRow2 = new ActionRowBuilder<TextInputBuilder>().addComponents(modalInput);

			// A closed form is still waited for, with the same ID it would open a second ticket
			const modalId = `tickets_modal:${interaction.id}`;
			const modal = new ModalBuilder()
				.setCustomId(modalId)
				.setTitle(await t("MODAL_TITLE"))
				.addComponents(modalRow1, modalRow2);

			await interaction.showModal(modal);

			try {
				const submitted = await interaction.awaitModalSubmit({
					time: 60_000 * 2, // 2 mins
					filter: i => i.user.id === interaction.user.id && i.customId === modalId,
				});

				const subject = submitted.fields.getTextInputValue("tickets_modal_subject");
				const desc = submitted.fields.getTextInputValue("tickets_modal_input");

				// The ticket is created even if this reply fails
				await submitted
					.reply({ content: await t("SUCCESS_TICKET"), flags: MessageFlags.Ephemeral })
					.catch(e => logger.warn("[Tickets] Failed to reply:", e));

				const name = shortenString(`${getUsername(interaction.user)}: ${subject}`, 100);
				const thread = await interaction.channel.threads.create({
					name,
					autoArchiveDuration: ThreadAutoArchiveDuration.ThreeDays,
					// @ts-ignore: bug in the discord.js types
					type: ChannelType.PrivateThread,
				});

				await TicketModel.create({
					guildId: interaction.guild.id,
					threadId: thread.id,
					authorId: interaction.user.id,
					subject,
				});

				await thread.members.add(interaction.user.id);
				await thread.members.add("@me");

				const ticketEmbedsButtons = [
					new ButtonBuilder()
						.setCustomId("tickets_adduser")
						.setStyle(ButtonStyle.Primary)
						.setLabel(await t("ADD_USER")),
					new ButtonBuilder()
						.setCustomId("tickets_closeticket")
						.setStyle(ButtonStyle.Danger)
						.setLabel(await t("CLOSE_TICKET")),
				];

				const author = await t("TICKET_AUTHOR", {
					user: interaction.user.toString(),
					time: Math.floor(Date.now() / 1_000),
				});

				const container = createContainer()
					.addTextDisplayComponents(createText(`## ${subject}\n-# ${author}`))
					.addSeparatorComponents(createSeparator())
					.addTextDisplayComponents(createText(`>>> ${desc}`));

				// Pinging a role in a private thread is what adds its members to it
				const { supportRoles } = await getTicketSettings(interaction.guild.id);
				const roles = supportRoles.filter(id => interaction.guild?.roles.cache.has(id));
				if (roles.length)
					container.addTextDisplayComponents(createText(`-# ${roles.map(id => `<@&${id}>`).join(" ")}`));

				container
					.addSeparatorComponents(createSeparator(false))
					.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(ticketEmbedsButtons));

				// Unlike embeds, mentions inside text displays do ping
				await thread.send({
					flags: MessageFlags.IsComponentsV2,
					components: [container],
					allowedMentions: { parse: [], roles },
				});

				const opened = await translateContext(interaction.guild, "tickets/ticket:LOG_OPENED", {
					user: interaction.user.toString(),
					thread: thread.toString(),
				});
				await postTicketLog(interaction.guild, `🎫 ${opened}\n> ${shortenString(subject, 200)}`);
			} catch (e) {
				logger.error(e);
			}

			break;
		}

		case "tickets_adduser": {
			const ticket = await getTicket(interaction.channel);
			const member = interaction.member as GuildMember;
			if (!ticket) return;

			if (member.id !== ticket.authorId && !(await isTicketStaff(member))) {
				await interaction.reply({
					content: await t("tickets/ticket:NO_PERMISSION"),
					flags: MessageFlags.Ephemeral,
				});
				break;
			}

			await interaction.reply({
				content: await t("ADD_USER_RES"),
				components: [
					new ActionRowBuilder<UserSelectMenuBuilder>().addComponents(
						new UserSelectMenuBuilder().setCustomId(ADD_USER_SELECT_ID).setMinValues(1).setMaxValues(5),
					),
				],
				flags: MessageFlags.Ephemeral,
			});

			break;
		}

		case "tickets_closeticket": {
			const ticket = await getTicket(interaction.channel);
			if (!ticket) return;

			if (!(await canCloseTicket(interaction.member as GuildMember, ticket))) {
				await interaction.reply({
					content: await t("tickets/ticket:NO_PERMISSION"),
					flags: MessageFlags.Ephemeral,
				});
				break;
			}

			const confirm = await interaction.reply({
				content: await t("CLOSE_TICKET_CONFIRM"),
				components: [
					new ActionRowBuilder<ButtonBuilder>().addComponents(
						new ButtonBuilder()
							.setCustomId("tickets_close_yes")
							.setStyle(ButtonStyle.Danger)
							.setLabel(await t("common:YES")),
						new ButtonBuilder()
							.setCustomId("tickets_close_no")
							.setStyle(ButtonStyle.Secondary)
							.setLabel(await t("common:NO")),
					),
				],
				flags: MessageFlags.Ephemeral,
				withResponse: true,
			});

			const button = await confirm.resource?.message
				?.awaitMessageComponent({ time: 60_000, filter: i => i.user.id === interaction.user.id })
				.catch(() => null);

			if (button?.customId !== "tickets_close_yes") {
				await interaction.deleteReply().catch(() => {});
				break;
			}

			await button.update({
				content: await t("tickets/ticket:CLOSE_DONE"),
				components: [],
			});
			await closeTicket(ticket.thread, interaction.user);

			break;
		}
	}
}
