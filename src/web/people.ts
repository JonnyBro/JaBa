import { Guild } from "discord.js";

export type Person = { id: string; name: string; avatar: string | null };

/** Discord's limit for one request */
const CHUNK = 100;

/** Names and avatars for lists, people who left the server are looked up in Discord */
export const getPeople = async (guild: Guild, ids: (string | null)[]) => {
	const unique = [...new Set(ids.filter((id): id is string => !!id))];
	const missing = unique.filter(id => !guild.members.cache.has(id));
	for (let i = 0; i < missing.length; i += CHUNK)
		await guild.members.fetch({ user: missing.slice(i, i + CHUNK) }).catch(() => null);

	const people = await Promise.all(
		unique.map(async (id): Promise<Person> => {
			const member = guild.members.cache.get(id);
			if (member) return { id, name: member.displayName, avatar: member.displayAvatarURL({ size: 64 }) };

			const user = await guild.client.users.fetch(id).catch(() => null);
			return { id, name: user?.displayName ?? id, avatar: user?.displayAvatarURL({ size: 64 }) ?? null };
		}),
	);

	return new Map(people.map(person => [person.id, person]));
};
