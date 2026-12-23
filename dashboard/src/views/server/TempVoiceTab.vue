<script setup lang="ts">
import { getTempVoice, updateTempVoice } from "@/api";
import type { GuildDetails, TempVoiceSettings } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/plugins/axios";
import { LoaderCircle, Save, TriangleAlert, X } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const MAX_CREATORS = 5;
const MAX_NAME = 100;
const MAX_LIMIT = 99;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const queryKey = ["guild", props.guild.id, "temp-voice"];
const tempVoice = useQuery({ queryKey, queryFn: () => getTempVoice(props.guild.id) });
const data = computed(() => tempVoice.data.value);

// Vue turns number inputs into numbers, but an emptied one gives back ""
const form = reactive<{ channels: string[]; name: string; limit: number | "" }>({ channels: [], name: "", limit: 0 });

const reset = (settings: TempVoiceSettings) =>
	Object.assign(form, { channels: [...settings.channels], name: settings.name ?? "", limit: settings.limit });

watch(
	() => data.value?.settings,
	settings => settings && reset(settings),
	{ immediate: true },
);

const payload = computed<TempVoiceSettings>(() => ({
	channels: form.channels,
	name: form.name.trim() || null,
	limit: Number(form.limit) || 0,
}));

const isDirty = computed(() => !!data.value && JSON.stringify(payload.value) !== JSON.stringify(data.value.settings));

const channelName = (id: string) => data.value?.channels.find(c => c.id === id)?.name ?? id;
const freeChannels = computed(() => data.value?.channels.filter(c => !form.channels.includes(c.id)) ?? []);

// The select only serves to pick a channel, it goes back to empty right after
const toAdd = ref<string | null>(null);
watch(toAdd, id => {
	if (!id) return;

	form.channels.push(id);
	toAdd.value = null;
});

const removeChannel = (id: string) => (form.channels = form.channels.filter(c => c !== id));

const save = useMutation({
	mutationFn: () => updateTempVoice(props.guild.id, payload.value),
	onSuccess: async () => {
		toast.success(t("tempVoice.saved"));
		await queryClient.invalidateQueries({ queryKey });
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<ErrorState v-if="tempVoice.isError.value" :error="tempVoice.error.value" @retry="tempVoice.refetch()" />
	<Skeleton v-else-if="!data" class="h-64" />

	<form v-else class="hud-panel space-y-6 p-4" @submit.prevent="save.mutate()">
		<div>
			<h2 class="hud-title text-lg">{{ $t("tempVoice.title") }}</h2>
			<p class="text-sm text-muted-foreground">{{ $t("tempVoice.hint") }}</p>
		</div>

		<p v-if="!data.hasPermissions" class="flex items-start gap-2 text-sm text-amber-600 dark:text-amber-400">
			<TriangleAlert class="mt-0.5 size-4 shrink-0" />
			{{ $t("tempVoice.noPermissions") }}
		</p>

		<div class="space-y-2">
			<Label for="temp-voice-channel">{{ $t("tempVoice.channels") }}</Label>
			<div v-if="form.channels.length" class="flex flex-wrap gap-2">
				<span
					v-for="id in form.channels"
					:key="id"
					class="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
				>
					{{ channelName(id) }}
					<button
						type="button"
						class="text-muted-foreground hover:text-foreground"
						:aria-label="$t('common.delete')"
						@click="removeChannel(id)"
					>
						<X class="size-3.5" />
					</button>
				</span>
			</div>
			<div class="max-w-sm">
				<ChannelSelect
					id="temp-voice-channel"
					v-model="toAdd"
					:channels="freeChannels"
					:disabled="form.channels.length >= MAX_CREATORS"
				/>
			</div>
			<p class="text-xs text-muted-foreground">{{ $t("tempVoice.channelsHint", { max: MAX_CREATORS }) }}</p>
		</div>

		<div class="grid gap-4 sm:grid-cols-2">
			<div class="space-y-2">
				<Label for="temp-voice-name">{{ $t("tempVoice.name") }}</Label>
				<Input
					id="temp-voice-name"
					v-model="form.name"
					:maxlength="MAX_NAME"
					:placeholder="data.defaultName"
					autocomplete="off"
				/>
				<p class="text-xs text-muted-foreground">{{ $t("tempVoice.nameHint", { user: "{user}" }) }}</p>
			</div>
			<div class="space-y-2">
				<Label for="temp-voice-limit">{{ $t("tempVoice.limit") }}</Label>
				<Input id="temp-voice-limit" v-model="form.limit" type="number" min="0" :max="MAX_LIMIT" />
				<p class="text-xs text-muted-foreground">{{ $t("tempVoice.limitHint") }}</p>
			</div>
		</div>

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
