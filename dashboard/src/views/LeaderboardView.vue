<script setup lang="ts">
import { getGuilds, getRepLeaderboard } from "@/api";
import { GUILD_LEADERBOARDS } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import PositionBadge from "@/components/common/PositionBadge.vue";
import RepButton from "@/components/common/RepButton.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import GuildLeaderboard from "@/components/server/GuildLeaderboard.vue";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/composables/useAuth";
import { useRouteQuery } from "@/composables/useRouteQuery";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/vue-query";
import { computed } from "vue";

const { me, isLoggedIn, isLoading } = useAuth();
const leaderboard = useQuery({ queryKey: ["leaderboard", "rep"], queryFn: getRepLeaderboard });
const guilds = useQuery({ queryKey: ["guilds"], queryFn: getGuilds, enabled: isLoggedIn });

const servers = computed(() => guilds.data.value?.filter(guild => guild.botPresent) ?? []);

const typeQuery = useRouteQuery("type", "rep");
const serverQuery = useRouteQuery("server", "");

const serverId = computed({
	get: () => (servers.value.find(guild => guild.id === serverQuery.value) ?? servers.value[0])?.id ?? "",
	set: id => (serverQuery.value = id),
});
// Only reputation is the same on all servers, everything else needs an account to know which servers to show
const type = computed(
	() => ((isLoggedIn.value || isLoading.value) && GUILD_LEADERBOARDS.find(name => name === typeQuery.value)) || "rep",
);
</script>

<template>
	<section class="space-y-4">
		<SectionTitle
			:title="$t('header.leaderboard')"
			:subtitle="$t(type === 'rep' ? 'leaderboard.subtitle' : 'leaderboard.serverSubtitle')"
		/>

		<div v-if="isLoggedIn" class="flex flex-col gap-2 sm:flex-row sm:items-center">
			<div class="flex flex-wrap gap-2">
				<Button
					v-for="name in ['rep', ...GUILD_LEADERBOARDS]"
					:key="name"
					:variant="type === name ? 'default' : 'outline'"
					size="sm"
					@click="typeQuery = name"
				>
					{{ $t(`leaderboard.${name}`) }}
				</Button>
			</div>
			<Select v-if="type !== 'rep' && servers.length" v-model="serverId">
				<SelectTrigger class="w-full sm:ml-auto sm:w-64" :aria-label="$t('leaderboard.server')">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem v-for="guild in servers" :key="guild.id" :value="guild.id">{{ guild.name }}</SelectItem>
				</SelectContent>
			</Select>
		</div>

		<template v-if="type !== 'rep'">
			<GuildLeaderboard v-if="serverId" :guild-id="serverId" :type="type" />
			<ErrorState v-else-if="guilds.isError.value" :error="guilds.error.value" @retry="guilds.refetch()" />
			<EmptyState v-else-if="guilds.data.value" :title="$t('servers.empty')" />
			<div v-else class="space-y-2">
				<Skeleton v-for="i in 10" :key="i" class="h-12 w-full" />
			</div>
		</template>
		<template v-else>
			<ErrorState
				v-if="leaderboard.isError.value"
				:error="leaderboard.error.value"
				@retry="leaderboard.refetch()"
			/>
			<div v-else-if="leaderboard.isPending.value" class="space-y-2">
				<Skeleton v-for="i in 10" :key="i" class="h-12 w-full" />
			</div>
			<EmptyState v-else-if="!leaderboard.data.value?.length" :title="$t('leaderboard.empty')" />

			<ol v-else class="hud-panel divide-y">
				<li
					v-for="entry in leaderboard.data.value"
					:key="entry.id"
					:class="cn('flex items-center gap-3 px-3 py-2', entry.id === me?.id && 'bg-hl/10')"
				>
					<PositionBadge :position="entry.position" class="w-10" />
					<UserAvatar :name="entry.displayName" :src="entry.avatar" class="size-8" />
					<span class="min-w-0 flex-1 truncate">{{ entry.displayName }}</span>
					<span class="font-hud text-lg">{{ formatNumber(entry.rep) }}</span>
					<RepButton :user-id="entry.id" :name="entry.displayName" />
				</li>
			</ol>
		</template>
	</section>
</template>
