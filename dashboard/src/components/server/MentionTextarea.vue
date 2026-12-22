<script setup lang="ts">
import { getMembers } from "@/api";
import type { GuildDetails } from "@/api/types";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { mentionKey } from "@/lib/mentions";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/vue-query";
import { refDebounced } from "@vueuse/core";
import { computed, nextTick, ref, useId, useTemplateRef, watch } from "vue";

const MAX_ROLES = 5;
const MAX_MEMBERS = 8;
const MAX_CHANNELS = 10;
const TYPED_MENTION = /(?:^|[\s(])(?:@([^\s@<>]{0,32})|#([^\s#<>]{0,32}))$/;

defineOptions({ inheritAttrs: false });

/** Without a guild it's a plain textarea */
const props = defineProps<{ guild?: GuildDetails }>();
const text = defineModel<string>({ required: true });

type Option = {
	id: string;
	name: string;
	insert: string;
	detail?: string;
	avatar?: string;
	color?: string;
};

const queryClient = useQueryClient();
const listId = useId();
const textarea = useTemplateRef("textarea");

const typed = ref<{ sign: "@" | "#"; query: string } | null>(null);
const active = ref(0);

const memberQuery = computed(() => (typed.value?.sign === "@" ? typed.value.query : null));
const search = refDebounced(memberQuery, 200);
const members = useQuery({
	queryKey: computed(() => ["guild", props.guild?.id, "mention-search", search.value]),
	queryFn: () => getMembers(props.guild!.id, { q: search.value || undefined, limit: MAX_MEMBERS }),
	enabled: () => !!props.guild && memberQuery.value !== null && search.value !== null,
	placeholderData: keepPreviousData,
});

const options = computed<Option[]>(() => {
	if (!props.guild || !typed.value) return [];

	const q = typed.value.query.toLowerCase();
	const matches = (name: string) => name.toLowerCase().includes(q);

	if (typed.value.sign === "#")
		return [...props.guild.channels, ...props.guild.voiceChannels]
			.filter(channel => matches(channel.name))
			.slice(0, MAX_CHANNELS)
			.map(({ id, name, category }) => ({
				id,
				name: `#${name}`,
				insert: `<#${id}>`,
				detail: category ?? undefined,
			}));

	const people = (members.data.value?.items ?? [])
		// The list is a moment behind the typing
		.filter(m => m.id === q || matches(m.username) || matches(m.displayName))
		.map(m => ({
			id: m.id,
			name: m.displayName,
			insert: `<@${m.id}>`,
			detail: m.username,
			avatar: m.avatar,
		}));
	const roles = props.guild.roles
		.filter(role => matches(role.name))
		.slice(0, MAX_ROLES)
		.map(role => ({ id: role.id, name: `@${role.name}`, insert: `<@&${role.id}>`, color: role.color }));
	const everyone = ["everyone", "here"]
		.filter(name => name.startsWith(q))
		.map(name => ({ id: name, name: `@${name}`, insert: `@${name}` }));

	return [...people, ...roles, ...everyone];
});

watch(typed, () => (active.value = 0));

const update = () => {
	const el = textarea.value;
	if (!props.guild || !el || el.selectionStart !== el.selectionEnd) {
		typed.value = null;
		return;
	}

	const match = el.value.slice(0, el.selectionStart).match(TYPED_MENTION);
	if (!match) typed.value = null;
	else typed.value = match[2] === undefined ? { sign: "@", query: match[1] ?? "" } : { sign: "#", query: match[2] };
};

const pick = async (option: Option) => {
	const el = textarea.value;
	if (!el || !typed.value) return;

	const end = el.selectionStart;
	const before = `${text.value.slice(0, end - typed.value.query.length - 1)}${option.insert} `;
	const next = before + text.value.slice(end).replace(/^ /, "");
	typed.value = null;

	// A mention is longer than a name, and maxlength only limits typing
	if (el.maxLength > 0 && next.length > el.maxLength) return;

	// The preview shows the name right away instead of asking for it
	if (option.avatar) queryClient.setQueryData(mentionKey(props.guild!.id, option.id), option.name);

	text.value = next;
	await nextTick();
	el.focus();
	el.setSelectionRange(before.length, before.length);
};

const onKeydown = (event: KeyboardEvent) => {
	const count = options.value.length;
	if (!count || event.isComposing) return;

	if (event.key === "ArrowDown") active.value = (active.value + 1) % count;
	else if (event.key === "ArrowUp") active.value = (active.value - 1 + count) % count;
	else if (event.key === "Enter" || event.key === "Tab") void pick(options.value[Math.min(active.value, count - 1)]);
	else if (event.key === "Escape") typed.value = null;
	else return;

	event.preventDefault();
};

// Moving the caret with these keys while the list is open would close and reopen it
const onKeyup = (event: KeyboardEvent) => {
	if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) update();
};
</script>

<template>
	<div class="relative">
		<textarea
			ref="textarea"
			v-model="text"
			v-bind="$attrs"
			:aria-controls="options.length ? listId : undefined"
			:aria-activedescendant="options.length ? `${listId}-${active}` : undefined"
			class="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-hl disabled:opacity-50"
			@input="update"
			@click="update"
			@keydown="onKeydown"
			@keyup="onKeyup"
			@blur="typed = null"
		/>
		<ul
			v-if="options.length"
			:id="listId"
			role="listbox"
			class="absolute inset-x-0 top-full z-20 max-h-64 overflow-y-auto border bg-popover p-1 text-sm text-popover-foreground shadow-md"
		>
			<li
				v-for="(option, i) in options"
				:id="`${listId}-${i}`"
				:key="option.id"
				role="option"
				:aria-selected="i === active"
				class="flex cursor-pointer items-center gap-2 px-2 py-1"
				:class="i === active && 'bg-accent text-accent-foreground'"
				@mouseenter="active = i"
				@mousedown.prevent="pick(option)"
			>
				<UserAvatar v-if="option.avatar" :name="option.name" :src="option.avatar" class="size-5" />
				<span
					v-else
					class="mx-1.25 size-2.5 shrink-0 rounded-full bg-muted-foreground"
					:style="option.color && { backgroundColor: option.color }"
				/>
				<span class="truncate">{{ option.name }}</span>
				<span v-if="option.detail" class="ml-auto truncate text-muted-foreground">{{ option.detail }}</span>
			</li>
		</ul>
	</div>
</template>
