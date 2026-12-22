const escapeHtml = (text: string) =>
	text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Escaped characters become HTML entities so the markdown rules below don't see them
const unescapeMarkdown = (text: string) =>
	text
		.replace(/\\(&(?:amp|lt|gt|quot);)/g, "$1")
		.replace(/\\([\\`*_~|#\-[\]()<>.:])/g, (_, char: string) => `&#${char.charCodeAt(0)};`);

const inline = (text: string) =>
	text
		.replace(/`([^`]+)`/g, '<code class="bg-muted px-1 font-mono text-[0.9em]">$1</code>')
		.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
		.replace(/__(.+?)__/g, "<u>$1</u>")
		.replace(/\*(.+?)\*/g, "<em>$1</em>")
		.replace(/~~(.+?)~~/g, "<s>$1</s>")
		.replace(/\|\|(.+?)\|\|/g, '<span class="bg-muted text-transparent hover:text-inherit">$1</span>')
		.replace(
			/\[([^\]]+)\]\(&lt;?(https?:\/\/[^\s)]+?)(?:&gt;)?\)/g,
			'<span class="text-sky-400 underline">$1</span>',
		);

const LINE_RULES: [RegExp, string][] = [
	[/^### (.*)$/, '<p class="text-base font-bold">$1</p>'],
	[/^## (.*)$/, '<p class="text-lg font-bold">$1</p>'],
	[/^# (.*)$/, '<p class="text-xl font-bold">$1</p>'],
	[/^-# (.*)$/, '<p class="text-xs text-muted-foreground">$1</p>'],
	[/^&gt; (.*)$/, '<p class="border-l-4 border-muted-foreground/40 pl-2">$1</p>'],
];

const MENTION = /&lt;(@!?|@&amp;|#)(\d+)&gt;|(?<![\w@])@(everyone|here)\b/g;

/** Mentions are the keys of `names`: "@id" for users, "@&id" for roles and "#id" for channels */
const renderMentions = (html: string, names: Record<string, string>) =>
	html.replace(MENTION, (_, sign: string | undefined, id: string | undefined, everyone: string | undefined) => {
		const key = `${sign?.replace("!", "").replace("&amp;", "&")}${id}`;
		const name = (sign === "#" ? "#" : "@") + (everyone ?? names[key] ?? id);

		return `<span class="bg-[rgb(88_101_242/0.3)] px-0.5 text-[rgb(201_205_251)]">${escapeHtml(name)}</span>`;
	});

/**
 * A rough preview of Discord markdown. The text is escaped first, so only the tags added here end up in the HTML
 */
export const renderDiscordMarkdown = (text: string, names: Record<string, string> = {}) =>
	unescapeMarkdown(escapeHtml(text))
		.split("\n")
		.map(line => {
			const content = renderMentions(inline(line), names);

			for (const [rule, html] of LINE_RULES) if (rule.test(content)) return content.replace(rule, html);

			return content ? `<p>${content}</p>` : "<p>&nbsp;</p>";
		})
		.join("");
