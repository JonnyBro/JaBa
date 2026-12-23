<script setup lang="ts">
import { getEconomySettings, updateEconomySettings } from "@/api";
import type { EconomySettings, GuildDetails } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { getErrorMessage } from "@/plugins/axios";
import { LoaderCircle, RotateCcw, Save } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

type Section = keyof EconomySettings;

// An emptied number input gives back ""
type Form = Record<Section, { enabled: boolean } & Record<string, number | boolean | "">>;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const queryKey = ["guild", props.guild.id, "economy-settings"];
const economy = useQuery({ queryKey, queryFn: () => getEconomySettings(props.guild.id) });

const form = ref<Form | null>(null);
const reset = (settings: EconomySettings) => (form.value = JSON.parse(JSON.stringify(settings)) as Form);

watch(
	() => economy.data.value?.settings,
	settings => settings && reset(settings),
	{ immediate: true },
);

const sections = computed(() => Object.entries(economy.data.value?.limits ?? {}) as [Section, Limits][]);
type Limits = Record<string, [min: number, max: number]>;

const same = (settings?: EconomySettings) => JSON.stringify(form.value) === JSON.stringify(settings);
const isDirty = computed(() => Boolean(economy.data.value) && !same(economy.data.value?.settings));
const isDefault = computed(() => same(economy.data.value?.defaults));

const minOf = (section: Section, field: string, min: number) =>
	field === "maxBet" ? Number(form.value?.[section].minBet) || min : min;

const save = useMutation({
	mutationFn: () => updateEconomySettings(props.guild.id, form.value as unknown as EconomySettings),
	onSuccess: async settings => {
		queryClient.setQueryData(queryKey, { ...economy.data.value, settings });
		toast.success(t("economySettings.saved"));
		// Pay for a shift is shown there
		await Promise.all(
			["economy", "me"].map(key => queryClient.invalidateQueries({ queryKey: ["guild", props.guild.id, key] })),
		);
	},
	onError: error => toast.error(getErrorMessage(error)),
});
</script>

<template>
	<ErrorState v-if="economy.isError.value" :error="economy.error.value" @retry="economy.refetch()" />
	<Skeleton v-else-if="!economy.data.value || !form" class="h-96" />

	<form v-else class="space-y-6" @submit.prevent="save.mutate()">
		<SectionTitle :title="$t('economySettings.title')" :subtitle="$t('economySettings.hint')" />

		<section v-for="[section, fields] in sections" :key="section" class="hud-panel space-y-4 p-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="hud-title text-lg">/{{ section }}</h2>
				<Label class="flex items-center gap-2 font-normal">
					<input v-model="form[section].enabled" type="checkbox" class="accent-hl" />
					{{ $t("economySettings.enabled") }}
				</Label>
			</div>

			<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" :class="!form[section].enabled && 'opacity-60'">
				<div v-for="([min, max], field) in fields" :key="field" class="space-y-2">
					<Label :for="`${section}-${field}`">{{ $t(`economySettings.fields.${field}`) }}</Label>
					<Input
						:id="`${section}-${field}`"
						v-model="form[section][field] as number"
						type="number"
						step="1"
						:min="minOf(section, field, min)"
						:max="max"
						required
					/>
				</div>
			</div>

			<p class="text-xs text-muted-foreground">{{ $t(`economySettings.hints.${section}`) }}</p>
		</section>

		<div class="flex flex-wrap justify-end gap-2">
			<Button
				type="button"
				variant="outline"
				class="mr-auto"
				:disabled="isDefault"
				@click="reset(economy.data.value.defaults)"
			>
				<RotateCcw />
				{{ $t("economySettings.defaults") }}
			</Button>
			<Button type="button" variant="ghost" :disabled="!isDirty" @click="reset(economy.data.value.settings)">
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
