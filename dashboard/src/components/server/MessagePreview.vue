<script setup lang="ts">
import { getMembers } from "@/api";
import type { GuildDetails, MessageBlock } from "@/api/types";
import { renderDiscordMarkdown } from "@/lib/markdown";
import { mentionedUsers, mentionKey } from "@/lib/mentions";

import { FileText } from "@lucide/vue";
import { useQueries } from "@tanstack/vue-query";
import { computed } from "vue";

const props = defineProps<{
	blocks: MessageBlock[];
	color: string | null;
	thumbnail?: string | null;
	/** A regular message without the container around it */
	plain?: boolean;
	/** Names of files shown under the message */
	files?: string[];
	/** Where to look up the names of mentioned members, roles and channels */
	guild?: GuildDetails;
}>();

// The bot puts the thumbnail next to the first text block, the same as a Discord section
const thumbnailIndex = computed(() => (props.thumbnail ? props.blocks.findIndex(b => b.type === "text") : -1));

const userIds = computed(() =>
	props.guild ? mentionedUsers(props.blocks.map(b => (b.type === "text" ? b.content : "")).join("\n")) : [],
);
const users = useQueries({
	queries: computed(() =>
		userIds.value.map(id => ({
			queryKey: mentionKey(props.guild!.id, id),
			queryFn: async () => {
				const { items } = await getMembers(props.guild!.id, { q: id, limit: 1 });
				return items.find(m => m.id === id)?.displayName ?? null;
			},
			staleTime: Infinity,
		})),
	),
});
const names = computed(() => ({
	...Object.fromEntries((props.guild?.roles ?? []).map(role => [`@&${role.id}`, role.name])),
	...Object.fromEntries(
		[...(props.guild?.channels ?? []), ...(props.guild?.voiceChannels ?? [])].map(c => [`#${c.id}`, c.name]),
	),
	...Object.fromEntries(
		userIds.value.flatMap((id, i) => {
			const name = users.value[i]?.data;
			return name ? [[`@${id}`, name]] : [];
		}),
	),
}));
</script>

<template>
	<div class="space-y-1.5">
		<p class="font-hud text-sm text-muted-foreground">{{ $t("messages.preview") }}</p>
		<div
			class="space-y-2 p-3 text-sm text-[rgb(219_222_225)]"
			:class="plain ? 'bg-[rgb(49_51_56)]' : 'border border-l-4 bg-[rgb(43_45_49)]'"
			:style="plain ? undefined : { borderLeftColor: color ?? 'transparent' }"
		>
			<template v-for="(block, i) in blocks" :key="i">
				<div v-if="block.type === 'text'" class="flex gap-3">
					<!-- eslint-disable-next-line vue/no-v-html -->
					<div
						class="min-w-0 flex-1 space-y-0.5 wrap-break-word"
						v-html="renderDiscordMarkdown(block.content, names)"
					/>
					<img
						v-if="i === thumbnailIndex"
						:src="thumbnail!"
						alt=""
						class="size-16 shrink-0 rounded-md object-cover"
					/>
				</div>
				<hr
					v-else-if="block.type === 'separator'"
					:class="[block.divider ? 'border-white/15' : 'border-transparent', block.large ? 'my-4' : 'my-1']"
				/>
				<div v-else-if="block.type === 'gallery'" class="grid grid-cols-2 gap-1">
					<img
						v-for="url in block.urls.filter(Boolean)"
						:key="url"
						:src="url"
						alt=""
						class="max-h-48 w-full object-cover"
						:class="block.urls.length === 1 && 'col-span-2'"
					/>
				</div>
				<div v-else-if="block.type === 'buttons'" class="flex flex-wrap gap-2">
					<span
						v-for="(button, j) in block.buttons"
						:key="j"
						class="rounded bg-[rgb(78_80_88)] px-3 py-1.5 text-white"
					>
						{{ button.label || "..." }}{{ "url" in button ? " ->" : "" }}
					</span>
				</div>
			</template>
			<p
				v-for="(name, i) in files"
				:key="i"
				class="flex items-center gap-2 rounded border border-white/10 bg-black/20 p-2"
			>
				<FileText class="size-4 shrink-0" />
				<span class="truncate">{{ name }}</span>
			</p>
			<slot />
		</div>
	</div>
</template>
