<script setup lang="ts">
import { getEconomyStats } from "@/api";
import type { GuildDetails } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import Hint from "@/components/common/Hint.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatCompact, formatDate, formatNumber } from "@/lib/format";
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

const RANGES = [7, 30, 90];
const NOON = 12 * 60 * 60 * 1000;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();

const days = ref(30);
const stats = useQuery({
	queryKey: ["guild", props.guild.id, "economy-stats", days],
	queryFn: () => getEconomyStats(props.guild.id, days.value),
	placeholderData: keepPreviousData,
});
const data = computed(() => stats.data.value);

const highest = (key: "earned" | "spent") => Math.max(0, ...(data.value?.daily.map(d => d[key]) ?? []));
// Both halves share one scale, so bars above and below the line can be compared
const scale = computed(() => {
	const [up, down] = [highest("earned"), highest("spent")];
	const total = up + down || 1;

	return { up, down, upHeight: `${(up / total) * 100}%`, downHeight: `${(down / total) * 100}%` };
});
const height = (value: number, max: number) => ({
	height: `${max ? (value / max) * 100 : 0}%`,
	minHeight: value ? "2px" : "0",
});

const signed = (n: number) => (n > 0 ? `+${formatNumber(n)}` : formatNumber(n));

// Days are UTC dates, noon keeps them on the same date in every timezone
const dayLabel = (day: number) => formatDate(day + NOON);
const dayHint = (point: { day: number; earned: number; spent: number }) =>
	t("economyStats.day", {
		day: dayLabel(point.day),
		earned: formatNumber(point.earned),
		spent: formatNumber(point.spent),
	});
</script>

<template>
	<div class="space-y-6">
		<SectionTitle :title="$t('economyStats.title')" :subtitle="$t('economyStats.hint')">
			<div class="flex gap-2">
				<Button
					v-for="range in RANGES"
					:key="range"
					size="sm"
					:variant="days === range ? 'default' : 'outline'"
					@click="days = range"
				>
					{{ $t("owner.stats.days", { n: range }) }}
				</Button>
			</div>
		</SectionTitle>

		<ErrorState v-if="stats.isError.value" :error="stats.error.value" @retry="stats.refetch()" />
		<Skeleton v-else-if="!data" class="h-96" />

		<div v-else class="space-y-6" :class="stats.isPlaceholderData.value && 'opacity-60'">
			<div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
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
					:value="signed(data.earned - data.spent)"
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
				<section class="hud-panel space-y-3 p-4">
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<h3 class="hud-title text-lg">{{ $t("economyStats.perDay") }}</h3>
						<div class="flex gap-4 text-sm text-muted-foreground">
							<span class="flex items-center gap-1.5">
								<span class="size-2.5 rounded-sm bg-[#2a78d6]" />
								{{ $t("economyStats.earned") }}
							</span>
							<span class="flex items-center gap-1.5">
								<span class="size-2.5 rounded-sm bg-[#eb6834]" />
								{{ $t("economyStats.spent") }}
							</span>
						</div>
					</div>

					<div class="flex h-56 gap-0.5" role="group" :aria-label="$t('economyStats.perDay')">
						<Hint v-for="point in data.daily" :key="point.day" :text="dayHint(point)">
							<div
								class="group flex h-full min-w-0 flex-1 cursor-default flex-col"
								tabindex="0"
								role="img"
								:aria-label="dayHint(point)"
							>
								<div class="flex items-end justify-center" :style="{ height: scale.upHeight }">
									<div
										class="w-full max-w-6 rounded-t-sm bg-[#2a78d6] transition-opacity group-hover:opacity-80"
										:style="height(point.earned, scale.up)"
									/>
								</div>
								<div class="-mx-0.5 h-px shrink-0 bg-border" />
								<div class="flex justify-center" :style="{ height: scale.downHeight }">
									<div
										class="w-full max-w-6 rounded-b-sm bg-[#eb6834] transition-opacity group-hover:opacity-80"
										:style="height(point.spent, scale.down)"
									/>
								</div>
							</div>
						</Hint>
					</div>

					<div class="flex justify-between font-hud text-xs text-muted-foreground">
						<span>{{ dayLabel(data.daily[0].day) }}</span>
						<span>
							{{
								$t("economyStats.peak", {
									earned: formatCompact(scale.up),
									spent: formatCompact(scale.down),
								})
							}}
						</span>
						<span>{{ dayLabel(data.daily[data.daily.length - 1].day) }}</span>
					</div>
				</section>

				<section class="hud-panel space-y-3 p-4">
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
								<TableCell class="text-right font-hud">{{ formatNumber(entry.earned) }}</TableCell>
								<TableCell class="text-right font-hud">{{ formatNumber(entry.spent) }}</TableCell>
								<TableCell class="text-right font-hud">
									{{ signed(entry.earned - entry.spent) }}
								</TableCell>
							</TableRow>
						</TableBody>
					</Table>
					<p class="text-xs text-muted-foreground">{{ $t("economyStats.sourceHint") }}</p>
				</section>
			</template>
		</div>
	</div>
</template>
