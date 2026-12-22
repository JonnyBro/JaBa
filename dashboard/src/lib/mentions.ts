export const mentionKey = (guildId: string, userId: string) => ["guild", guildId, "mention", userId];

export const mentionedUsers = (text: string) => [
	...new Set([...text.matchAll(/<@!?(\d{15,20})>/g)].map(match => match[1])),
];
