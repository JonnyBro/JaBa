<script setup lang="ts">
import { addEmoji, deleteEmoji, getEmojis, renameEmoji } from "@/api";
import type { Emoji, GuildDetails } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { emojiName, fitEmoji } from "@/lib/emoji-file";
import { getErrorMessage } from "@/plugins/axios";
import { LoaderCircle, Pencil, Plus, Trash2 } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { useObjectUrl } from "@vueuse/core";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const NAME = /^\w{2,32}$/;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const emojis = useQuery({
	queryKey: ["guild", props.guild.id, "emojis"],
	queryFn: () => getEmojis(props.guild.id),
});
const data = computed(() => emojis.data.value);
const refresh = () => queryClient.invalidateQueries({ queryKey: ["guild", props.guild.id, "emojis"] });

const search = ref("");
const shown = computed(() => {
	const q = search.value.trim().toLowerCase();
	return data.value?.emojis.filter(emoji => emoji.name.toLowerCase().includes(q)) ?? [];
});
const animated = computed(() => data.value?.emojis.filter(emoji => emoji.animated).length ?? 0);
const hasLocked = computed(() => data.value?.canAdd && data.value.emojis.some(emoji => !emoji.editable));

const name = ref("");
const nameValid = computed(() => NAME.test(name.value));

const file = ref<File>();
const preview = useObjectUrl(file);
const addOpen = ref(false);

const openAdd = () => {
	file.value = undefined;
	name.value = "";
	addOpen.value = true;
};

const pickFile = async (event: Event) => {
	const input = event.target as HTMLInputElement;
	const picked = input.files?.[0];
	if (!picked) return;

	try {
		const fitted = await fitEmoji(picked);
		if (!fitted) throw new Error(t("emojis.tooBig"));

		file.value = fitted;
		name.value ||= emojiName(picked.name);
	} catch (error) {
		// The browser's own decoding errors don't say anything useful
		toast.error(error instanceof DOMException ? t("emojis.badImage") : getErrorMessage(error));
		file.value = undefined;
		input.value = "";
	}
};

const add = useMutation({
	mutationFn: (upload: File) => addEmoji(props.guild.id, name.value, upload),
	onSuccess: () => {
		toast.success(t("emojis.added"));
		addOpen.value = false;
		void refresh();
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const submitAdd = () => {
	if (file.value && nameValid.value && !add.isPending.value) add.mutate(file.value);
};

const selected = ref<Emoji | null>(null);
const renameOpen = ref(false);
const deleteOpen = ref(false);

const askRename = (emoji: Emoji) => {
	selected.value = emoji;
	name.value = emoji.name;
	renameOpen.value = true;
};

const askDelete = (emoji: Emoji) => {
	selected.value = emoji;
	deleteOpen.value = true;
};

const rename = useMutation({
	mutationFn: (emoji: Emoji) => renameEmoji(props.guild.id, emoji.id, name.value),
	onSuccess: () => {
		toast.success(t("emojis.renamed"));
		renameOpen.value = false;
		void refresh();
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const submitRename = () => {
	if (selected.value && nameValid.value && !rename.isPending.value) rename.mutate(selected.value);
};

const remove = useMutation({
	mutationFn: (emoji: Emoji) => deleteEmoji(props.guild.id, emoji.id),
	onSuccess: () => {
		toast.success(t("emojis.deleted"));
		deleteOpen.value = false;
		void refresh();
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<div class="space-y-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<p class="text-muted-foreground">{{ $t("emojis.intro") }}</p>
			<Button :disabled="!data?.canAdd" @click="openAdd">
				<Plus />
				{{ $t("emojis.add") }}
			</Button>
		</div>

		<ErrorState v-if="emojis.isError.value" :error="emojis.error.value" @retry="emojis.refetch()" />
		<Skeleton v-else-if="!data" class="h-48" />
		<template v-else>
			<p v-if="!data.canAdd" class="text-sm text-muted-foreground">{{ $t("emojis.cantAdd") }}</p>
			<p v-else-if="hasLocked" class="text-sm text-muted-foreground">{{ $t("emojis.locked") }}</p>

			<div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted-foreground">
				<span>{{ $t("emojis.static", { n: data.emojis.length - animated, max: data.slots }) }}</span>
				<span>{{ $t("emojis.animated", { n: animated, max: data.slots }) }}</span>
				<Input
					v-if="data.emojis.length"
					v-model="search"
					class="sm:ml-auto sm:w-64"
					:placeholder="$t('emojis.search')"
					:aria-label="$t('emojis.search')"
				/>
			</div>

			<EmptyState v-if="!shown.length" :title="$t(data.emojis.length ? 'emojis.notFound' : 'emojis.empty')" />
			<ul v-else class="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
				<li v-for="emoji in shown" :key="emoji.id" class="hud-panel flex items-center gap-3 p-2">
					<img :src="emoji.url" :alt="emoji.name" loading="lazy" class="size-10 shrink-0 object-contain" />
					<div class="min-w-0 flex-1">
						<p class="truncate text-sm font-medium">{{ emoji.name }}</p>
						<p v-if="emoji.author" class="truncate text-xs text-muted-foreground">
							{{ $t("emojis.addedBy", { name: emoji.author }) }}
						</p>
					</div>
					<template v-if="emoji.editable">
						<Button
							variant="ghost"
							size="icon-sm"
							:title="$t('emojis.rename')"
							:aria-label="$t('emojis.rename')"
							@click="askRename(emoji)"
						>
							<Pencil />
						</Button>
						<Button
							variant="ghost"
							size="icon-sm"
							:title="$t('common.delete')"
							:aria-label="$t('common.delete')"
							@click="askDelete(emoji)"
						>
							<Trash2 />
						</Button>
					</template>
				</li>
			</ul>
		</template>
	</div>

	<Dialog v-model:open="addOpen">
		<DialogContent>
			<DialogHeader>
				<DialogTitle>{{ $t("emojis.addTitle") }}</DialogTitle>
				<DialogDescription>{{ $t("emojis.formHint") }}</DialogDescription>
			</DialogHeader>
			<form class="space-y-4" @submit.prevent="submitAdd">
				<div class="space-y-2">
					<Label for="emoji-file">{{ $t("emojis.file") }}</Label>
					<div class="flex items-center gap-3">
						<img v-if="preview" :src="preview" alt="" class="size-10 shrink-0 object-contain" />
						<input
							id="emoji-file"
							type="file"
							accept="image/png,image/jpeg,image/gif,image/webp"
							class="min-w-0 text-sm"
							@change="pickFile"
						/>
					</div>
				</div>
				<div class="space-y-2">
					<Label for="emoji-name">{{ $t("emojis.name") }}</Label>
					<Input id="emoji-name" v-model="name" maxlength="32" autocomplete="off" />
					<p class="text-xs text-muted-foreground">{{ $t("emojis.nameHint") }}</p>
				</div>
				<DialogFooter>
					<Button type="submit" :disabled="!file || !nameValid || add.isPending.value">
						<LoaderCircle v-if="add.isPending.value" class="animate-spin" />
						{{ $t("emojis.add") }}
					</Button>
				</DialogFooter>
			</form>
		</DialogContent>
	</Dialog>

	<Dialog v-model:open="renameOpen">
		<DialogContent>
			<DialogHeader>
				<DialogTitle>{{ $t("emojis.rename") }}</DialogTitle>
				<DialogDescription>{{ $t("emojis.nameHint") }}</DialogDescription>
			</DialogHeader>
			<form class="space-y-4" @submit.prevent="submitRename">
				<Input v-model="name" maxlength="32" autocomplete="off" :aria-label="$t('emojis.name')" />
				<DialogFooter>
					<Button type="submit" :disabled="!nameValid || rename.isPending.value">
						<LoaderCircle v-if="rename.isPending.value" class="animate-spin" />
						{{ $t("common.save") }}
					</Button>
				</DialogFooter>
			</form>
		</DialogContent>
	</Dialog>

	<ConfirmDialog
		v-model:open="deleteOpen"
		:title="$t('emojis.deleteTitle', { name: selected?.name })"
		:description="$t('emojis.deleteText')"
		:confirm-text="$t('common.delete')"
		:loading="remove.isPending.value"
		@confirm="selected && remove.mutate(selected)"
	/>
</template>
