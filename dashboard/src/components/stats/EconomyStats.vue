<script setup lang="ts">
import { getEconomyStats } from "@/api";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import StatTile from "@/components/common/StatTile.vue";
import DailyChart from "@/components/stats/DailyChart.vue";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCompact, formatNumber, formatSigned } from "@/lib/format";
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { computed } from "vue";

const props = defineProps<{ guildId: string; days: number }>();

const stats = useQuery({
	queryKey: computed(() => ["guild", props.guildId, "economy-stats", props.days]),
	queryFn: () => getEconomyStats(props.guildId, props.days),
	placeholderData: keepPreviousData,
});
const data = computed(() => stats.data.value);
const points = computed(() => data.value?.daily.map(d => ({ day: d.day, up: d.earned, down: d.spent })) ?? []);
</script>

<template>
	<ErrorState v-if="stats.isError.value" :error="stats.error.value" @retry="stats.refetch()" />
	<Skeleton v-else-if="!data" class="h-96" />

	<div v-else class="space-y-6" :class="stats.isPlaceholderData.value && 'opacity-60'">
		<div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
			<StatTile
				:label="$t('economyStats.total')"
				:value="formatCompact(data.totals.cash + data.totals.bank)"
				:hint="
					$t('economyStats.split', {
						cash: formatCompact(data.totals.cash),
						bank: formatCompact(data.totals.bank),
					})
				"
			/>
			<StatTile
				:label="$t('economyStats.average')"
				:value="formatCompact(data.totals.average)"
				:hint="$t('economyStats.holders', { n: formatNumber(data.totals.holders) })"
			/>
			<StatTile
				:label="$t('economyStats.richest')"
				:value="`${data.totals.richestShare}%`"
				:hint="$t('economyStats.richestHint')"
			/>
			<StatTile
				:label="$t('economyStats.change', { n: data.days })"
				:value="formatSigned(data.earned - data.spent)"
				:hint="
					$t('economyStats.flow', {
						earned: formatCompact(data.earned),
						spent: formatCompact(data.spent),
					})
				"
			/>
		</div>

		<EmptyState
			v-if="!data.sources.length"
			:title="$t('economyStats.empty')"
			:description="$t('economyStats.emptyText')"
		/>

		<template v-else>
			<DailyChart
				:title="$t('economyStats.perDay')"
				:points="points"
				:up="$t('economyStats.earned')"
				:down="$t('economyStats.spent')"
				:describe="
					(p, day) => $t('economyStats.day', { day, earned: formatNumber(p.up), spent: formatNumber(p.down) })
				"
				:peak="
					(earned, spent) =>
						$t('economyStats.peak', { earned: formatCompact(earned), spent: formatCompact(spent) })
				"
			/>

			<section class="hud-panel table-cards space-y-3 p-4">
				<h3 class="hud-title text-lg">{{ $t("economyStats.bySource") }}</h3>
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>{{ $t("economyStats.source") }}</TableHead>
							<TableHead class="text-right">{{ $t("economyStats.earned") }}</TableHead>
							<TableHead class="text-right">{{ $t("economyStats.spent") }}</TableHead>
							<TableHead class="text-right">{{ $t("economyStats.net") }}</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						<TableRow v-for="entry in data.sources" :key="entry.source">
							<TableCell>{{ $t(`economyStats.sources.${entry.source}`) }}</TableCell>
							<TableCell :data-label="$t('economyStats.earned')" class="text-right font-hud">{{
								formatNumber(entry.earned)
							}}</TableCell>
							<TableCell :data-label="$t('economyStats.spent')" class="text-right font-hud">{{
								formatNumber(entry.spent)
							}}</TableCell>
							<TableCell :data-label="$t('economyStats.net')" class="text-right font-hud">
								{{ formatSigned(entry.earned - entry.spent) }}
							</TableCell>
						</TableRow>
					</TableBody>
				</Table>
				<p class="text-xs text-muted-foreground">{{ $t("economyStats.sourceHint") }}</p>
			</section>
		</template>
	</div>
</template>
