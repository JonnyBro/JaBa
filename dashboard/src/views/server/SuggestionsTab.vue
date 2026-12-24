<script setup lang="ts">
import { getSuggestionSettings, updateSuggestionSettings } from "@/api";
import type { GuildDetails, SuggestionSettings } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import SuggestionList from "@/components/server/SuggestionList.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/plugins/axios";
import { LoaderCircle, Save } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, reactive, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const MAX_COOLDOWN = 7 * 24 * 60;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const queryKey = ["guild", props.guild.id, "suggestion-settings"];
const settings = useQuery({ queryKey, queryFn: () => getSuggestionSettings(props.guild.id) });
const data = computed(() => settings.data.value);

// Vue turns number inputs into numbers, but an emptied one gives back ""
const form = reactive<Omit<SuggestionSettings, "cooldown"> & { cooldown: number | "" }>({
	channel: null,
	threads: false,
	dm: true,
	cooldown: 0,
});

const reset = (saved: SuggestionSettings) => Object.assign(form, saved);

watch(data, saved => saved && reset(saved), { immediate: true });

const payload = computed<SuggestionSettings>(() => ({
	channel: form.channel,
	threads: form.threads,
	dm: form.dm,
	cooldown: Number(form.cooldown) || 0,
}));

const isDirty = computed(() => !!data.value && JSON.stringify(payload.value) !== JSON.stringify(data.value));

const save = useMutation({
	mutationFn: () => updateSuggestionSettings(props.guild.id, payload.value),
	onSuccess: async () => {
		toast.success(t("suggestions.saved"));
		await queryClient.invalidateQueries({ queryKey });
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<div class="space-y-6">
		<SuggestionList :guild-id="guild.id" />

		<ErrorState v-if="settings.isError.value" :error="settings.error.value" @retry="settings.refetch()" />
		<Skeleton v-else-if="!data" class="h-48" />

		<form v-else class="hud-panel space-y-4 p-4" @submit.prevent="save.mutate()">
			<div>
				<h2 class="hud-title text-lg">{{ $t("suggestions.settingsTitle") }}</h2>
				<p class="text-sm text-muted-foreground">{{ $t("suggestions.hint") }}</p>
			</div>

			<div class="grid gap-4 sm:grid-cols-2">
				<div class="space-y-2">
					<Label for="suggestions-channel">{{ $t("suggestions.channel") }}</Label>
					<ChannelSelect
						id="suggestions-channel"
						v-model="form.channel"
						:channels="guild.channels"
						nullable
					/>
				</div>
				<div class="space-y-2">
					<Label for="suggestions-cooldown">{{ $t("suggestions.cooldown") }}</Label>
					<Input
						id="suggestions-cooldown"
						v-model="form.cooldown"
						type="number"
						min="0"
						:max="MAX_COOLDOWN"
					/>
					<p class="text-xs text-muted-foreground">{{ $t("suggestions.cooldownHint") }}</p>
				</div>
			</div>

			<Label class="flex items-center gap-2 font-normal">
				<input v-model="form.threads" type="checkbox" class="accent-hl" />
				{{ $t("suggestions.threads") }}
			</Label>
			<Label class="flex items-center gap-2 font-normal">
				<input v-model="form.dm" type="checkbox" class="accent-hl" />
				{{ $t("suggestions.dm") }}
			</Label>

			<div class="flex justify-end gap-2">
				<Button type="button" variant="ghost" :disabled="!isDirty" @click="reset(data)">
					{{ $t("common.cancel") }}
				</Button>
				<Button type="submit" :disabled="!isDirty || save.isPending.value">
					<LoaderCircle v-if="save.isPending.value" class="animate-spin" />
					<Save v-else />
					{{ $t("common.save") }}
				</Button>
			</div>
		</form>
	</div>
</template>
