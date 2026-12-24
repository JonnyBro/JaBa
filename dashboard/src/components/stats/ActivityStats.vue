<script setup lang="ts">
import { getActivityStats } from "@/api";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import StatTile from "@/components/common/StatTile.vue";
import DailyChart from "@/components/stats/DailyChart.vue";
import { Skeleton } from "@/components/ui/skeleton";
import { formatAverage, formatCompact, formatMinutes, formatNumber, formatSigned } from "@/lib/format";
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { computed } from "vue";

const props = defineProps<{ guildId: string; days: number }>();

const stats = useQuery({
	queryKey: computed(() => ["guild", props.guildId, "activity", props.days]),
	queryFn: () => getActivityStats(props.guildId, props.days),
	placeholderData: keepPreviousData,
});
const data = computed(() => stats.data.value);

const messages = computed(() => data.value?.daily.map(d => ({ day: d.day, up: d.messages })) ?? []);
const voice = computed(() => data.value?.daily.map(d => ({ day: d.day, up: d.voiceMinutes })) ?? []);
const members = computed(() => data.value?.daily.map(d => ({ day: d.day, up: d.joins, down: d.leaves })) ?? []);
const topCount = computed(() => data.value?.channels[0]?.count || 1);
</script>

<template>
	<ErrorState v-if="stats.isError.value" :error="stats.error.value" @retry="stats.refetch()" />
	<Skeleton v-else-if="!data" class="h-96" />

	<div v-else class="space-y-6" :class="stats.isPlaceholderData.value && 'opacity-60'">
		<div class="grid grid-cols-2 gap-3 xl:grid-cols-4">
			<StatTile :label="$t('activityStats.members')" :value="formatNumber(data.members)" />
			<StatTile
				:label="$t('activityStats.change', { n: data.days })"
				:value="formatSigned(data.joins - data.leaves)"
				:hint="$t('activityStats.flow', { joins: formatNumber(data.joins), leaves: formatNumber(data.leaves) })"
			/>
			<StatTile
				:label="$t('activityStats.messages')"
				:value="formatCompact(data.messages)"
				:hint="$t('activityStats.average', { n: formatAverage(data.messages / data.days) })"
			/>
			<StatTile
				:label="$t('activityStats.voice')"
				:value="formatMinutes(data.voiceMinutes)"
				:hint="$t('activityStats.average', { n: formatMinutes(Math.round(data.voiceMinutes / data.days)) })"
			/>
		</div>

		<EmptyState
			v-if="!data.messages && !data.joins && !data.leaves && !data.voiceMinutes"
			:title="$t('activityStats.empty')"
			:description="$t('activityStats.emptyText')"
		/>

		<template v-else>
			<DailyChart
				:title="$t('activityStats.messagesPerDay')"
				:points="messages"
				:up="$t('activityStats.messages')"
				:describe="(p, day) => $t('activityStats.messagesDay', { day, n: formatNumber(p.up) })"
				:peak="n => $t('activityStats.messagesPeak', { n: formatNumber(n) })"
			/>

			<DailyChart
				:title="$t('activityStats.voicePerDay')"
				:points="voice"
				:up="$t('activityStats.voice')"
				:describe="(p, day) => $t('activityStats.voiceDay', { day, time: formatMinutes(p.up) })"
				:peak="n => $t('activityStats.voicePeak', { time: formatMinutes(n) })"
			/>

			<DailyChart
				:title="$t('activityStats.membersPerDay')"
				:points="members"
				:up="$t('activityStats.joins')"
				:down="$t('activityStats.leaves')"
				:describe="
					(p, day) =>
						$t('activityStats.membersDay', {
							day,
							joins: formatNumber(p.up),
							leaves: formatNumber(p.down),
						})
				"
				:peak="
					(joins, leaves) =>
						$t('activityStats.membersPeak', {
							joins: formatNumber(joins),
							leaves: formatNumber(leaves),
						})
				"
			/>

			<section v-if="data.channels.length" class="hud-panel space-y-3 p-4">
				<h3 class="hud-title text-lg">{{ $t("activityStats.channels") }}</h3>
				<ol class="space-y-2">
					<li
						v-for="channel in data.channels"
						:key="channel.id"
						class="grid grid-cols-[8rem_1fr_4rem] items-center gap-3 sm:grid-cols-[14rem_1fr_5rem]"
					>
						<span class="truncate" :class="!channel.name && 'text-muted-foreground'">
							{{ channel.name ? `#${channel.name}` : $t("activityStats.deletedChannel") }}
						</span>
						<div class="hud-bar">
							<span class="bg-[#2a78d6]!" :style="{ width: `${(channel.count / topCount) * 100}%` }" />
						</div>
						<span class="text-right font-hud tabular">{{ formatNumber(channel.count) }}</span>
					</li>
				</ol>
			</section>
		</template>
	</div>
</template>
