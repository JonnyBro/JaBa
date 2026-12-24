import { transaction, updateMember } from "@/helpers/economy/economy.js";
import { getUsername, translateContext } from "@/helpers/functions.js";
import useClient from "@/utils/use-client.js";
import { Guild, User } from "discord.js";

/** Moves credits between the wallet and the bank, false when there aren't enough of them */
export const moveCredits = async (guild: Guild, userId: string, action: "deposit" | "withdraw", credits: number) => {
	const { _id } = await useClient().getMemberData(guild.id, userId);
	const label = await translateContext(guild, "economy/bank:BANK");
	const deposit = action === "deposit";

	const result = await updateMember(deposit ? { _id, money: { $gte: credits } } : { _id, bank: { $gte: credits } }, {
		$inc: deposit ? { money: -credits, bank: credits } : { money: credits, bank: -credits },
		$push: { transactions: transaction(label, credits, deposit ? "send" : "got") },
	});

	return result.modifiedCount === 1;
};

/** From one bank to another, false when the sender doesn't have enough */
export const transferCredits = async (guild: Guild, from: User, to: User, credits: number) => {
	const client = useClient();
	const [sender, receiver] = await Promise.all([
		client.getMemberData(guild.id, from.id),
		client.getMemberData(guild.id, to.id),
	]);
	const [sent, got] = await Promise.all([
		translateContext(guild, "economy/bank:TRANSFER_TO", { user: getUsername(to) }),
		translateContext(guild, "economy/bank:TRANSFER_FROM", { user: getUsername(from) }),
	]);

	const result = await updateMember(
		{ _id: sender._id, bank: { $gte: credits } },
		{ $inc: { bank: -credits }, $push: { transactions: transaction(sent, credits, "send") } },
	);
	if (!result.modifiedCount) return false;

	await updateMember(
		{ _id: receiver._id },
		{ $inc: { bank: credits }, $push: { transactions: transaction(got, credits, "got") } },
	);

	return true;
};
