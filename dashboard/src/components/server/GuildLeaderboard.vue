<script setup lang="ts">
import { getGuildLeaderboard } from "@/api";
import type { GuildLeaderboardType } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import PositionBadge from "@/components/common/PositionBadge.vue";
import RepButton from "@/components/common/RepButton.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/composables/useAuth";
import { formatMinutes, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/vue-query";
import { computed } from "vue";

const props = defineProps<{ guildId: string; type: GuildLeaderboardType }>();

const { me } = useAuth();
const leaderboard = useQuery({
	queryKey: computed(() => ["guild", props.guildId, "leaderboard", props.type]),
	queryFn: () => getGuildLeaderboard(props.guildId, props.type),
});
</script>

<template>
	<ErrorState v-if="leaderboard.isError.value" :error="leaderboard.error.value" @retry="leaderboard.refetch()" />
	<div v-else-if="leaderboard.isPending.value" class="space-y-2">
		<Skeleton v-for="i in 8" :key="i" class="h-12 w-full" />
	</div>
	<EmptyState v-else-if="!leaderboard.data.value?.items.length" :title="$t('leaderboard.empty')" />

	<ol v-else class="hud-panel divide-y">
		<li
			v-for="entry in leaderboard.data.value.items"
			:key="entry.id"
			:class="cn('flex items-center gap-3 px-3 py-2', entry.id === me?.id && 'bg-hl/10')"
		>
			<PositionBadge :position="entry.position" class="w-10" />
			<UserAvatar :name="entry.displayName" :src="entry.avatar" class="size-8" />
			<span class="min-w-0 flex-1 truncate">{{ entry.displayName }}</span>

			<span v-if="type === 'credits'" class="font-hud text-lg">{{ formatNumber(entry.money + entry.bank) }}</span>
			<span v-else-if="type === 'voice'" class="font-hud text-lg">{{ formatMinutes(entry.voiceMinutes) }}</span>
			<span v-else-if="type === 'stream'" class="font-hud text-lg">{{ formatMinutes(entry.streamMinutes) }}</span>
			<span v-else-if="type === 'invites'" class="font-hud text-lg">{{ formatNumber(entry.invites) }}</span>
			<div v-else class="w-20 shrink-0 space-y-1 sm:w-40">
				<p class="flex justify-between font-hud text-sm">
					<span>{{ $t("leaderboard.levelShort", { n: entry.level }) }}</span>
					<span class="hidden text-muted-foreground sm:inline"
						>{{ entry.exp }} / {{ entry.nextLevelExp }}</span
					>
				</p>
				<div class="hud-bar">
					<span :style="{ width: `${Math.min(100, (entry.exp / entry.nextLevelExp) * 100)}%` }" />
				</div>
			</div>
			<RepButton :user-id="entry.id" :name="entry.displayName" />
		</li>
	</ol>
</template>
