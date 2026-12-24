<script setup lang="ts">
import { getStarboard, updateStarboard } from "@/api";
import type { GuildDetails, StarboardSettings } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/plugins/axios";
import { LoaderCircle, Save, X } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const MAX_COUNT = 100;
const MAX_IGNORED = 25;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const queryKey = ["guild", props.guild.id, "starboard"];
const starboard = useQuery({ queryKey, queryFn: () => getStarboard(props.guild.id) });
const data = computed(() => starboard.data.value);

// Vue turns number inputs into numbers, but an emptied one gives back ""
const form = reactive<Omit<StarboardSettings, "count"> & { count: number | "" }>({
	channel: null,
	emoji: "",
	count: 1,
	selfStar: false,
	ignoredChannels: [],
});

const reset = (settings: StarboardSettings) =>
	Object.assign(form, { ...settings, ignoredChannels: [...settings.ignoredChannels] });

watch(
	() => data.value?.settings,
	settings => settings && reset(settings),
	{ immediate: true },
);

const payload = computed<StarboardSettings>(() => ({
	channel: form.channel,
	emoji: form.emoji.trim(),
	count: Number(form.count),
	selfStar: form.selfStar,
	ignoredChannels: form.ignoredChannels,
}));

const isDirty = computed(() => !!data.value && JSON.stringify(payload.value) !== JSON.stringify(data.value.settings));

// Server emojis are picked with the buttons, their raw text would only confuse
const unicodeEmoji = computed({
	get: () => (form.emoji.startsWith("<") ? "" : form.emoji),
	set: value => (form.emoji = value),
});

const channelName = (id: string) => props.guild.channels.find(c => c.id === id)?.name ?? id;
const freeChannels = computed(() => props.guild.channels.filter(c => !form.ignoredChannels.includes(c.id)));

// The select only serves to pick a channel, it goes back to empty right after
const toIgnore = ref<string | null>(null);
watch(toIgnore, id => {
	if (!id) return;

	form.ignoredChannels.push(id);
	toIgnore.value = null;
});

const unignore = (id: string) => (form.ignoredChannels = form.ignoredChannels.filter(c => c !== id));

const save = useMutation({
	mutationFn: () => updateStarboard(props.guild.id, payload.value),
	onSuccess: async () => {
		toast.success(t("starboard.saved"));
		await queryClient.invalidateQueries({ queryKey });
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<ErrorState v-if="starboard.isError.value" :error="starboard.error.value" @retry="starboard.refetch()" />
	<Skeleton v-else-if="!data" class="h-64" />

	<form v-else class="space-y-6" @submit.prevent="save.mutate()">
		<section class="hud-panel space-y-6 p-4">
			<div>
				<h2 class="hud-title text-lg">{{ $t("starboard.title") }}</h2>
				<p class="text-sm text-muted-foreground">{{ $t("starboard.hint") }}</p>
			</div>

			<div class="grid gap-4 sm:grid-cols-2">
				<div class="space-y-2">
					<Label for="starboard-channel">{{ $t("starboard.channel") }}</Label>
					<ChannelSelect id="starboard-channel" v-model="form.channel" :channels="guild.channels" nullable />
				</div>
				<div class="space-y-2">
					<Label for="starboard-count">{{ $t("starboard.count") }}</Label>
					<Input id="starboard-count" v-model="form.count" type="number" min="1" :max="MAX_COUNT" required />
					<p class="text-xs text-muted-foreground">{{ $t("starboard.countHint") }}</p>
				</div>
			</div>

			<div class="space-y-2">
				<Label for="starboard-emoji">{{ $t("starboard.emoji") }}</Label>
				<Input
					id="starboard-emoji"
					v-model="unicodeEmoji"
					class="w-24"
					maxlength="32"
					placeholder="⭐"
					autocomplete="off"
				/>
				<div v-if="data.emojis.length" class="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
					<button
						v-for="emoji in data.emojis"
						:key="emoji.value"
						type="button"
						:class="
							cn(
								'rounded-md border p-1 hover:bg-accent',
								form.emoji === emoji.value ? 'border-hl bg-accent' : 'border-transparent',
							)
						"
						:title="emoji.name"
						:aria-label="emoji.name"
						:aria-pressed="form.emoji === emoji.value"
						@click="form.emoji = emoji.value"
					>
						<img :src="emoji.url" alt="" class="size-6 object-contain" loading="lazy" />
					</button>
				</div>
				<p class="text-xs text-muted-foreground">{{ $t("starboard.emojiHint") }}</p>
			</div>

			<Label class="flex items-center gap-2 font-normal">
				<input v-model="form.selfStar" type="checkbox" class="accent-hl" />
				{{ $t("starboard.selfStar") }}
			</Label>
		</section>

		<section class="hud-panel space-y-3 p-4">
			<div>
				<h2 class="hud-title text-lg">{{ $t("starboard.ignoredTitle") }}</h2>
				<p class="text-sm text-muted-foreground">{{ $t("starboard.ignoredHint") }}</p>
			</div>

			<div v-if="form.ignoredChannels.length" class="flex flex-wrap gap-2">
				<span
					v-for="id in form.ignoredChannels"
					:key="id"
					class="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
				>
					#{{ channelName(id) }}
					<button
						type="button"
						class="text-muted-foreground hover:text-foreground"
						:aria-label="$t('common.delete')"
						@click="unignore(id)"
					>
						<X class="size-3.5" />
					</button>
				</span>
			</div>

			<div class="max-w-sm">
				<ChannelSelect
					v-model="toIgnore"
					:channels="freeChannels"
					:disabled="form.ignoredChannels.length >= MAX_IGNORED"
				/>
			</div>
		</section>

		<div class="flex justify-end gap-2">
			<Button type="button" variant="ghost" :disabled="!isDirty" @click="reset(data.settings)">
				{{ $t("common.cancel") }}
			</Button>
			<Button type="submit" :disabled="!isDirty || save.isPending.value">
				<LoaderCircle v-if="save.isPending.value" class="animate-spin" />
				<Save v-else />
				{{ $t("common.save") }}
			</Button>
		</div>
	</form>
</template>
