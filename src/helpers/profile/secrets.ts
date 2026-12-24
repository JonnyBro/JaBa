import UserModel from "@/models/UserModel.js";
import useClient from "@/utils/use-client.js";

/** Hidden achievements of the dashboard. Only the browser sees them, so they are easy to fake and give no credits */
export const SECRET_IDS = [
	"snowball",
	"snowman",
	"demolition",
	"rolled",
	"fling",
	"hat",
	"bitten",
	"ride",
	"woke",
	"friend",
	"dodge",
	"newYear",
] as const;
type SecretId = (typeof SECRET_IDS)[number];

export const isSecret = (id: unknown): id is SecretId => SECRET_IDS.some(secret => secret === id);

/** False when the user has already found it */
export const findSecret = async (userId: string, id: SecretId) => {
	const client = useClient();
	await client.getUserData(userId);
	const result = await client.db.updateOne(
		UserModel,
		{ id: userId, secrets: { $ne: id } },
		{ $addToSet: { secrets: id } },
	);

	return result.modifiedCount === 1;
};
