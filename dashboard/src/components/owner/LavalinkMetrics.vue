<script setup lang="ts">
import type { LavalinkMetrics } from "@/api/types";
import StatTile from "@/components/common/StatTile.vue";
import { formatNumber } from "@/lib/format";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ metrics: LavalinkMetrics }>();

const { t } = useI18n();

const loadsTotal = computed(() => props.metrics.loads.reduce((sum, item) => sum + item.count, 0));
const loadsFailed = computed(() => props.metrics.loads.find(item => item.key === "error")?.count ?? 0);
const failedPercent = computed(() =>
	loadsTotal.value ? `${Math.round((loadsFailed.value / loadsTotal.value) * 1000) / 10}%` : "-",
);
const gcAverage = computed(() => {
	const { count, seconds } = props.metrics.gc;
	return count ? `${Math.round((seconds / count) * 10_000) / 10} ms` : "-";
});

const lists = computed(() =>
	[
		{
			title: t("owner.lavalink.metrics.sources"),
			items: props.metrics.sources.map(item => ({
				label: item.key || t("owner.lavalink.metrics.unknown"),
				count: item.count,
			})),
		},
		{
			title: t("owner.lavalink.metrics.loads"),
			items: props.metrics.loads.map(item => ({
				label: t(`owner.lavalink.metrics.results.${item.key}`),
				count: item.count,
			})),
		},
		{
			title: t("owner.lavalink.metrics.guilds"),
			items: props.metrics.guilds.map(item => ({ label: item.key, count: item.count })),
		},
	]
		.filter(list => list.items.length)
		.map(list => ({ ...list, max: Math.max(1, ...list.items.map(item => item.count)) })),
);
</script>

<template>
	<div class="space-y-4">
		<p class="text-sm text-muted-foreground">{{ $t("owner.lavalink.metrics.sinceStart") }}</p>

		<div class="grid grid-cols-2 gap-4 lg:grid-cols-4">
			<StatTile :label="$t('owner.lavalink.metrics.played')" :value="formatNumber(metrics.played)" />
			<StatTile
				:label="$t('owner.lavalink.metrics.failed')"
				:value="failedPercent"
				:hint="
					$t('owner.lavalink.metrics.failedHint', {
						failed: formatNumber(loadsFailed),
						total: formatNumber(loadsTotal),
					})
				"
			/>
			<StatTile
				:label="$t('owner.lavalink.metrics.gc')"
				:value="gcAverage"
				:hint="$t('owner.lavalink.metrics.gcHint', { value: formatNumber(metrics.gc.count) })"
			/>
			<StatTile
				:label="$t('owner.lavalink.metrics.errors')"
				:value="formatNumber(metrics.logs.errors)"
				:hint="$t('owner.lavalink.metrics.warnings', { value: formatNumber(metrics.logs.warnings) })"
			/>
		</div>

		<div v-if="lists.length" class="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
			<section v-for="list in lists" :key="list.title" class="hud-panel space-y-3 p-4">
				<h4 class="hud-title text-lg">{{ list.title }}</h4>
				<ol class="space-y-2">
					<li
						v-for="(item, index) in list.items"
						:key="index"
						class="grid grid-cols-[8rem_1fr_4rem] items-center gap-3"
					>
						<span class="truncate font-hud" :title="item.label">{{ item.label }}</span>
						<div class="hud-bar">
							<span class="bg-hl!" :style="{ width: `${(item.count / list.max) * 100}%` }" />
						</div>
						<span class="text-right font-hud tabular">{{ formatNumber(item.count) }}</span>
					</li>
				</ol>
			</section>
		</div>
	</div>
</template>
