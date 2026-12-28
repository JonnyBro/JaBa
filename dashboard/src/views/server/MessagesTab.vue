<script setup lang="ts">
import {
	editMessage,
	getScheduledMessages,
	getSentMessage,
	scheduleMessage,
	sendMessage,
	updateScheduledMessage,
} from "@/api";
import type {
	GuildDetails,
	MessageBlock,
	MessageButton,
	MessageRepeat,
	ScheduledMessage,
	SentMessage,
} from "@/api/types";
import LeaveGuard from "@/components/common/LeaveGuard.vue";
import BlocksEditor from "@/components/server/BlocksEditor.vue";
import ButtonsEditor from "@/components/server/ButtonsEditor.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import MentionTextarea from "@/components/server/MentionTextarea.vue";
import MessageFiles from "@/components/server/MessageFiles.vue";
import MessagePreview from "@/components/server/MessagePreview.vue";
import ScheduledMessages from "@/components/server/ScheduledMessages.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cleanBlocks, cleanButtons } from "@/lib/blocks";
import { formatFileSize, toDateTimeInput } from "@/lib/format";
import {
	attachmentKey,
	attachmentUrl,
	fromSent,
	fromUpload,
	isMedia,
	MAX_FILES,
	MAX_FILES_SIZE,
	releaseFile,
	type MessageFile,
} from "@/lib/message-files";
import { getErrorMessage } from "@/plugins/axios";
import { CalendarClock, ExternalLink, LoaderCircle, Pencil, Save, Send, X } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const MAX_CONTENT = 2000;
const MAX_GALLERY_ITEMS = 10;
const REPEATS = ["none", "daily", "weekly"] as const;
const MAX_DELAY = 365 * 24 * 60 * 60 * 1000;
const MESSAGE_LINK = /\/channels\/(\d+)\/(\d+)\/(\d+)/;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const scheduledKey = ["guild", props.guild.id, "scheduled"];
const scheduled = useQuery({
	queryKey: scheduledKey,
	queryFn: () => getScheduledMessages(props.guild.id),
	refetchInterval: 60_000,
});
const roles = computed(() => scheduled.data.value?.roles ?? []);

const defaultColor = props.guild.embedColor ?? "#5865F2";

const channelId = ref<string | null>(null);
const plain = ref(false);
const useColor = ref(true);
const color = ref(defaultColor);
const mentions = ref(false);
const content = ref("");
const buttons = ref<MessageButton[]>([]);
const blocks = ref<MessageBlock[]>([{ type: "text", content: "" }]);
const files = ref<MessageFile[]>([]);

const link = ref("");
const editing = ref<SentMessage | null>(null);
const editingScheduled = ref<ScheduledMessage | null>(null);
const later = ref(false);
const sendAt = ref("");
const repeat = ref<(typeof REPEATS)[number]>("none");
const sendAtLimits = () => ({
	min: toDateTimeInput(Date.now() + 60_000),
	max: toDateTimeInput(Date.now() + MAX_DELAY),
});

const editingChannel = computed(
	() => props.guild.channels.find(c => c.id === editing.value?.channelId)?.name ?? editing.value?.channelId,
);

const accent = computed(() => (useColor.value ? color.value : null));
const cleaned = computed(() => cleanBlocks(blocks.value));
const cleanedButtons = computed(() => cleanButtons(buttons.value));

const galleryKeys = (list: MessageBlock[]) =>
	new Set(list.flatMap(b => (b.type === "gallery" ? b.urls.map(attachmentKey).filter(key => key !== null) : [])));
const usedKeys = computed(() => galleryKeys(blocks.value));

const dropFiles = (unwanted: (file: MessageFile) => boolean) => {
	files.value.filter(unwanted).forEach(releaseFile);
	files.value = files.value.filter(file => !unwanted(file));
};

// An image taken out of its gallery would otherwise come back as a file under the message
watch(usedKeys, (now, before) => dropFiles(({ key }) => before.has(key) && !now.has(key)));

const placeMedia = () => {
	for (const file of files.value.filter(f => isMedia(f) && !usedKeys.value.has(f.key))) {
		const url = attachmentUrl(file.key);
		const gallery = [...blocks.value]
			.reverse()
			.find(b => b.type === "gallery" && (b.urls.includes("") || b.urls.length < MAX_GALLERY_ITEMS));

		if (gallery?.type !== "gallery") blocks.value.push({ type: "gallery", urls: [url] });
		else if (gallery.urls.includes("")) gallery.urls[gallery.urls.indexOf("")] = url;
		else gallery.urls.push(url);
	}
};

watch(plain, now => {
	if (!now && !editing.value) placeMedia();
});

const addFiles = (added: File[]) => {
	if (files.value.length + added.length > MAX_FILES) {
		toast.error(t("messages.tooManyFiles", { n: MAX_FILES }));
		return;
	}

	const size = [...files.value, ...added].reduce((sum, file) => sum + (file.size ?? 0), 0);
	if (size > MAX_FILES_SIZE) {
		toast.error(t("messages.filesTooBig", { size: formatFileSize(MAX_FILES_SIZE) }));
		return;
	}

	files.value.push(...added.map(fromUpload));
	if (!plain.value) placeMedia();
};

const removeFile = (key: string) => {
	const url = attachmentUrl(key);

	blocks.value = blocks.value
		.map(b => (b.type === "gallery" && b.urls.includes(url) ? { ...b, urls: b.urls.filter(u => u !== url) } : b))
		.filter(b => b.type !== "gallery" || b.urls.length);
	dropFiles(file => file.key === key);
};

const dragging = ref(false);
const hasFiles = (event: DragEvent) => !!event.dataTransfer?.types.includes("Files");

const onDragOver = (event: DragEvent) => {
	if (!hasFiles(event)) return;

	event.preventDefault();
	dragging.value = true;
};

const onDrop = (event: DragEvent) => {
	dragging.value = false;
	if (!hasFiles(event)) return;

	event.preventDefault();
	addFiles([...event.dataTransfer!.files]);
};

const onPaste = (event: ClipboardEvent) => {
	// Office apps put a picture next to copied text, the text is what people want then
	if (!event.clipboardData?.files.length || event.clipboardData.types.includes("text/plain")) return;

	event.preventDefault();
	addFiles([...event.clipboardData.files]);
};

const state = computed(() =>
	JSON.stringify({
		text: plain.value ? content.value : cleaned.value,
		buttons: plain.value ? cleanedButtons.value : [],
		files: files.value.map(file => file.key),
		color: accent.value,
		sendAt: later.value ? [sendAt.value, repeat.value] : null,
	}),
);
/** What is already sent or saved */
const savedState = ref(state.value);
const isEmpty = computed(() => !files.value.length && !(plain.value ? content.value.trim() : cleaned.value.length));
const isDirty = computed(
	() => state.value !== savedState.value && !(isEmpty.value && !editing.value && !editingScheduled.value),
);

const reset = (message: SentMessage | ScheduledMessage | null) => {
	dropFiles(() => true);

	const entry = message && "sendAt" in message ? message : null;
	editingScheduled.value = entry;
	editing.value = message && "url" in message ? message : null;
	if (entry) channelId.value = entry.channelId;
	later.value = !!entry;
	sendAt.value = entry && !entry.failed ? toDateTimeInput(entry.sendAt) : "";
	repeat.value = entry?.repeat ?? "none";

	link.value = "";
	plain.value = message?.plain ?? false;
	content.value = message?.content ?? "";
	// The scheduled ones come from the query cache, which can't be edited in place
	buttons.value = message?.buttons.map(b => ({ ...b })) ?? [];
	useColor.value = !message || message.color !== null;
	color.value = message?.color ?? defaultColor;
	mentions.value = entry?.mentions ?? false;
	blocks.value = message?.blocks.length
		? (JSON.parse(JSON.stringify(message.blocks)) as MessageBlock[])
		: [{ type: "text", content: "" }];
	files.value = message?.files.map(fromSent) ?? [];
	savedState.value = state.value;
};

onBeforeUnmount(() => files.value.forEach(releaseFile));

const load = useMutation({
	mutationFn: () => {
		const [, guildId, channel, message] = link.value.match(MESSAGE_LINK) ?? [];
		if (guildId !== props.guild.id || !channel || !message) throw new Error(t("messages.badLink"));

		return getSentMessage(props.guild.id, channel, message);
	},
	onSuccess: reset,
	onError: error => toast.error(getErrorMessage(error)),
});

const canSend = computed(
	() =>
		(editing.value || channelId.value) &&
		(!later.value || sendAt.value) &&
		(files.value.length || (plain.value ? content.value.trim() : cleaned.value.length)),
);

const send = useMutation({
	mutationFn: (): Promise<{ url: string } | { id: string }> => {
		const body = {
			plain: plain.value,
			content: content.value,
			buttons: cleanedButtons.value,
			blocks: plain.value ? [] : cleaned.value,
			color: accent.value,
			mentions: mentions.value,
		};
		const uploads = files.value.flatMap(({ key, file }) => (file ? [{ key, file }] : []));
		const keep = files.value.filter(f => !f.file).map(f => f.key);

		if (later.value) {
			const entry = {
				...body,
				channelId: channelId.value!,
				sendAt: new Date(sendAt.value).getTime(),
				repeat: repeat.value === "none" ? null : (repeat.value satisfies MessageRepeat),
				timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
			};

			return editingScheduled.value
				? updateScheduledMessage(props.guild.id, editingScheduled.value.id, { ...entry, keep }, uploads)
				: scheduleMessage(props.guild.id, entry, uploads);
		}

		if (!editing.value) return sendMessage(props.guild.id, { ...body, channelId: channelId.value! }, uploads);

		const [, , channel, message] = editing.value.url.match(MESSAGE_LINK)!;

		return editMessage(props.guild.id, channel, message, { ...body, keep }, uploads);
	},
	onSuccess: result => {
		if (!("url" in result)) {
			toast.success(t("messages.scheduledToast"));
			reset(null);
			void queryClient.invalidateQueries({ queryKey: scheduledKey });
			return;
		}

		const { url } = result;
		toast.success(t(editing.value ? "messages.edited" : "messages.sent"), {
			action: { label: t("common.open"), onClick: () => window.open(url) },
		});
		if (editing.value) reset(null);
		else savedState.value = state.value;
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const onDeleted = (id: string) => {
	if (editingScheduled.value?.id === id) reset(null);
	void queryClient.invalidateQueries({ queryKey: scheduledKey });
};

const fileNames = computed(() => Object.fromEntries(files.value.map(f => [f.key, f.name])));

const preview = computed(() => {
	const images = new Map(files.value.map(f => [f.key, f.image]));

	if (plain.value) {
		const urls = [...images.values()].filter(image => image !== null);
		const list: MessageBlock[] = [
			{ type: "text", content: content.value },
			{ type: "gallery", urls },
			{ type: "buttons", buttons: cleanedButtons.value },
		];

		return { blocks: cleanBlocks(list), files: files.value.filter(f => !f.image).map(f => f.name) };
	}

	const list = cleaned.value.map(block => {
		if (block.type !== "gallery") return block;

		return {
			...block,
			urls: block.urls.map(url => {
				const key = attachmentKey(url);
				return key ? (images.get(key) ?? "") : url;
			}),
		};
	});

	return {
		blocks: cleanBlocks(list),
		files: files.value.filter(f => !f.image || !usedKeys.value.has(f.key)).map(f => f.name),
	};
});
</script>

<template>
	<div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
		<div class="space-y-4">
			<LeaveGuard :dirty="isDirty" />
			<div v-if="editing" class="hud-panel flex flex-wrap items-center gap-2 p-4">
				<p class="mr-auto min-w-0 truncate">{{ $t("messages.editing", { channel: editingChannel }) }}</p>
				<Button as="a" variant="ghost" size="sm" :href="editing.url" target="_blank" rel="noopener">
					<ExternalLink />
					{{ $t("common.open") }}
				</Button>
				<Button type="button" variant="outline" size="sm" :disabled="send.isPending.value" @click="reset(null)">
					<X />
					{{ $t("common.cancel") }}
				</Button>
			</div>
			<div v-else-if="editingScheduled" class="hud-panel flex items-center gap-2 p-4">
				<p class="mr-auto min-w-0 truncate">{{ $t("messages.editingScheduled") }}</p>
				<Button type="button" variant="outline" size="sm" :disabled="send.isPending.value" @click="reset(null)">
					<X />
					{{ $t("common.cancel") }}
				</Button>
			</div>
			<form v-else class="hud-panel space-y-2 p-4" @submit.prevent="load.mutate()">
				<Label for="message-link">{{ $t("messages.editTitle") }}</Label>
				<div class="flex flex-col gap-2 sm:flex-row">
					<Input id="message-link" v-model="link" :placeholder="$t('messages.linkPlaceholder')" />
					<Button type="submit" variant="outline" :disabled="!link.trim() || load.isPending.value">
						<LoaderCircle v-if="load.isPending.value" class="animate-spin" />
						<Pencil v-else />
						{{ $t("common.edit") }}
					</Button>
				</div>
				<p class="text-xs text-muted-foreground">{{ $t("messages.editHint") }}</p>
			</form>

			<ScheduledMessages
				v-if="scheduled.data.value?.items.length"
				:guild="guild"
				:items="scheduled.data.value.items"
				:editing-id="editingScheduled?.id"
				@edit="reset"
				@deleted="onDeleted"
			/>

			<form
				class="space-y-4"
				:class="dragging && 'outline-2 outline-offset-4 outline-hl outline-dashed'"
				@submit.prevent="send.mutate()"
				@dragover="onDragOver"
				@dragleave="dragging = false"
				@drop="onDrop"
				@paste="onPaste"
			>
				<div class="hud-panel grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
					<div v-if="!editing" class="space-y-2 sm:col-span-2">
						<Label for="message-channel">{{ $t("messages.channel") }}</Label>
						<ChannelSelect id="message-channel" v-model="channelId" :channels="guild.channels" />
					</div>
					<div class="space-y-1 sm:col-span-2">
						<Label class="flex items-center gap-2 font-normal">
							<input v-model="plain" type="checkbox" class="accent-hl" :disabled="!!editing" />
							{{ $t("messages.plain") }}
						</Label>
						<p class="text-xs text-muted-foreground">
							{{ $t(editing ? "messages.plainLocked" : "messages.plainHint") }}
						</p>
					</div>
					<Label v-if="!plain" class="flex items-center gap-2 font-normal">
						<input v-model="useColor" type="checkbox" class="accent-hl" />
						{{ $t("messages.color") }}
						<input
							v-if="useColor"
							v-model="color"
							type="color"
							class="h-6 w-10 cursor-pointer bg-transparent"
						/>
					</Label>
					<Label class="flex items-center gap-2 font-normal">
						<input v-model="mentions" type="checkbox" class="accent-hl" />
						{{ $t("messages.mentions") }}
					</Label>
					<Label v-if="!editing" class="flex items-center gap-2 font-normal sm:col-span-2">
						<input v-model="later" type="checkbox" class="accent-hl" :disabled="!!editingScheduled" />
						{{ $t("messages.later") }}
					</Label>
					<template v-if="later">
						<div class="space-y-2">
							<Label for="message-time">{{ $t("messages.sendAt") }}</Label>
							<Input
								id="message-time"
								v-model="sendAt"
								type="datetime-local"
								v-bind="sendAtLimits()"
								required
							/>
						</div>
						<div class="space-y-2">
							<Label for="message-repeat">{{ $t("messages.repeat") }}</Label>
							<Select id="message-repeat" v-model="repeat">
								<SelectTrigger class="w-full">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem v-for="option in REPEATS" :key="option" :value="option">
										{{ $t(`messages.repeats.${option}`) }}
									</SelectItem>
								</SelectContent>
							</Select>
						</div>
					</template>
				</div>

				<template v-if="plain">
					<div class="hud-panel space-y-3 p-3">
						<MentionTextarea
							v-model="content"
							:guild="guild"
							rows="6"
							:maxlength="MAX_CONTENT"
							:aria-label="$t('messages.blocks.text')"
							:placeholder="$t('messages.textPlaceholder')"
						/>
						<p class="text-right font-hud text-xs text-muted-foreground">
							{{ content.length }} / {{ MAX_CONTENT }}
						</p>
						<p class="font-hud text-sm text-muted-foreground">{{ $t("messages.blocks.buttons") }}</p>
						<ButtonsEditor v-model="buttons" :roles="roles" />
					</div>
				</template>
				<BlocksEditor v-else v-model="blocks" :guild="guild" :roles="roles" :file-names="fileNames" />

				<MessageFiles :files="files" @add="addFiles" @remove="removeFile" />

				<div class="flex justify-end">
					<Button type="submit" :disabled="!canSend || send.isPending.value">
						<LoaderCircle v-if="send.isPending.value" class="animate-spin" />
						<Save v-else-if="editing || editingScheduled" />
						<CalendarClock v-else-if="later" />
						<Send v-else />
						{{
							$t(
								editing || editingScheduled
									? "common.save"
									: later
										? "messages.schedule"
										: "messages.send",
							)
						}}
					</Button>
				</div>
			</form>
		</div>

		<div class="lg:sticky lg:top-20 lg:self-start">
			<MessagePreview
				:guild="guild"
				:blocks="preview.blocks"
				:files="preview.files"
				:color="accent"
				:plain="plain"
			/>
		</div>
	</div>
</template>
