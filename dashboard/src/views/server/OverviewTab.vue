<script setup lang="ts">
import { getActivityStats, getAudit, getOverview } from "@/api";
import type { GuildDetails, GuildFeature, GuildFeatureId, GuildProblem } from "@/api/types";
import ErrorState from "@/components/common/ErrorState.vue";
import Hint from "@/components/common/Hint.vue";
import StatTile from "@/components/common/StatTile.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { auditChannel } from "@/lib/audit";
import { formatCompact, formatDateTime, formatMinutes, formatRelative, formatSigned } from "@/lib/format";
import { MANAGE_GROUPS, MEMBER_GROUP } from "@/lib/server-tabs";
import { cn } from "@/lib/utils";
import { CircleCheck, TriangleAlert } from "@lucide/vue";
import { useQuery } from "@tanstack/vue-query";
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const DAYS = 7;
const RECENT_CHANGES = 5;
const ICONS = Object.fromEntries(
	[MEMBER_GROUP, ...MANAGE_GROUPS].flatMap(g => g.tabs).map(tab => [tab.name, tab.icon]),
);

const FEATURES: Record<GuildFeatureId, { tab: string; label: string }> = {
	music: { tab: "server-music", label: "server.tabs.music" },
	birthdays: { tab: "server-settings", label: "overview.birthdays" },
	warns: { tab: "server-warns", label: "overview.warns" },
	modlog: { tab: "server-modlog", label: "server.tabs.modlog" },
	honeypot: { tab: "server-honeypot", label: "server.tabs.honeypot" },
	tickets: { tab: "server-tickets", label: "server.tabs.tickets" },
	shop: { tab: "server-shop", label: "server.tabs.shop" },
	customRoles: { tab: "server-economy-settings", label: "economyStats.sources.role" },
	goal: { tab: "server-economy", label: "economy.goal.title" },
	greetings: { tab: "server-greetings", label: "server.tabs.greetings" },
	autoroles: { tab: "server-greetings", label: "greetings.autorolesTitle" },
	levels: { tab: "server-levels", label: "server.tabs.levels" },
	tempVoice: { tab: "server-temp-voice", label: "server.tabs.tempVoice" },
	starboard: { tab: "server-starboard", label: "server.tabs.starboard" },
	suggestions: { tab: "server-suggestions", label: "server.tabs.suggestions" },
	gameServers: { tab: "server-gameservers", label: "server.tabs.gameservers" },
};

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();

const overview = useQuery({
	queryKey: ["guild", props.guild.id, "overview"],
	queryFn: () => getOverview(props.guild.id),
	// People fix things in Discord or another tab and come back to look
	staleTime: 0,
	refetchOnWindowFocus: true,
});
const activity = useQuery({
	queryKey: ["guild", props.guild.id, "activity", DAYS],
	queryFn: () => getActivityStats(props.guild.id, DAYS),
});
const audit = useQuery({
	queryKey: ["guild", props.guild.id, "audit", { page: 1, limit: RECENT_CHANGES }],
	queryFn: () => getAudit(props.guild.id, { page: 1, limit: RECENT_CHANGES }),
});

const tab = (name: string) => ({ name, params: { id: props.guild.id } });

const broken = computed(() => overview.data.value?.features.filter(feature => feature.problems.length) ?? []);

const permissionNames = (permissions: string[]) => permissions.map(name => t(`permissions.${name}`)).join(", ");

const describe = (problem: GuildProblem) => {
	if (problem.type === "channel") return t("overview.problems.channel");
	if (problem.type === "roles") return t("overview.problems.roles", { roles: problem.names.join(", ") });
	if (problem.type === "deletedRoles")
		return t("overview.problems.deletedRoles", { n: problem.count }, problem.count);

	const permissions = permissionNames(problem.permissions);
	if (!problem.channelId) return t("overview.problems.permissions", { permissions });

	const channel = [...props.guild.channels, ...props.guild.voiceChannels].find(c => c.id === problem.channelId);
	return t("overview.problems.channelPermissions", {
		channel: `#${channel?.name ?? problem.channelId}`,
		permissions,
	});
};

const status = (feature: GuildFeature) => {
	if (feature.problems.length) return { text: "overview.broken", class: "text-amber-600 dark:text-amber-400" };
	return feature.enabled
		? { text: "overview.on", class: "text-emerald-600 dark:text-emerald-400" }
		: { text: "overview.off", class: "text-muted-foreground" };
};
</script>

<template>
	<div class="space-y-6">
		<ErrorState v-if="overview.isError.value" :error="overview.error.value" @retry="overview.refetch()" />
		<Skeleton v-else-if="!overview.data.value" class="h-64" />
		<template v-else>
			<section v-if="broken.length" class="hud-panel divide-y">
				<div class="p-4">
					<h3 class="flex items-center gap-2 hud-title text-lg">
						<TriangleAlert class="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
						{{ $t("overview.brokenTitle") }}
					</h3>
					<p class="text-sm text-muted-foreground">{{ $t("overview.brokenHint") }}</p>
				</div>
				<div v-for="feature in broken" :key="feature.id" class="flex flex-wrap items-start gap-x-4 gap-y-2 p-4">
					<div class="min-w-0 flex-1 basis-64 space-y-1">
						<p class="font-medium">{{ $t(FEATURES[feature.id].label) }}</p>
						<ul class="space-y-1 text-sm wrap-anywhere text-muted-foreground">
							<li v-for="(problem, i) in feature.problems" :key="i">{{ describe(problem) }}</li>
						</ul>
					</div>
					<Button as-child variant="outline" size="sm">
						<RouterLink :to="tab(FEATURES[feature.id].tab)">{{ $t("common.open") }}</RouterLink>
					</Button>
				</div>
			</section>
			<p v-else class="hud-panel flex items-center gap-2 p-4">
				<CircleCheck class="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
				{{ $t("overview.allGood") }}
			</p>

			<section class="space-y-3">
				<h3 class="hud-title text-lg">{{ $t("overview.features") }}</h3>
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
					<RouterLink
						v-for="feature in overview.data.value.features"
						:key="feature.id"
						:to="tab(FEATURES[feature.id].tab)"
						class="hud-panel flex items-center gap-3 p-3 transition-colors hover:border-hl"
					>
						<component
							:is="ICONS[FEATURES[feature.id].tab]"
							class="size-4 shrink-0 text-muted-foreground"
						/>
						<span class="min-w-0 flex-1">{{ $t(FEATURES[feature.id].label) }}</span>
						<Badge variant="outline" :class="cn(status(feature).class)">
							{{ $t(status(feature).text) }}
						</Badge>
					</RouterLink>
				</div>
				<p v-if="overview.data.value.missing.length" class="text-sm text-muted-foreground">
					{{ $t("overview.missing", { permissions: permissionNames(overview.data.value.missing) }) }}
				</p>
			</section>
		</template>

		<section v-if="activity.data.value" class="space-y-3">
			<div class="flex items-center justify-between gap-2">
				<h3 class="hud-title text-lg">{{ $t("overview.week") }}</h3>
				<RouterLink :to="tab('server-stats')" class="text-sm text-hl hover:underline">
					{{ $t("overview.allStats") }}
				</RouterLink>
			</div>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
				<StatTile :label="$t('activityStats.messages')" :value="formatCompact(activity.data.value.messages)" />
				<StatTile :label="$t('activityStats.voice')" :value="formatMinutes(activity.data.value.voiceMinutes)" />
				<StatTile
					class="max-sm:col-span-2"
					:label="$t('overview.members')"
					:value="formatSigned(activity.data.value.joins - activity.data.value.leaves)"
				/>
			</div>
		</section>

		<section v-if="audit.data.value?.items.length" class="space-y-3">
			<div class="flex items-center justify-between gap-2">
				<h3 class="hud-title text-lg">{{ $t("overview.changes") }}</h3>
				<RouterLink :to="tab('server-audit')" class="text-sm text-hl hover:underline">
					{{ $t("overview.allChanges") }}
				</RouterLink>
			</div>
			<ul class="hud-panel divide-y">
				<li
					v-for="entry in audit.data.value.items"
					:key="entry.id"
					class="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2"
				>
					<UserAvatar :name="entry.actorName" :src="entry.actorAvatar" class="size-6" />
					<p class="min-w-0 flex-1 wrap-anywhere">
						<span class="font-medium">{{ entry.actorName }}</span>
						{{ " " }}
						<span class="text-muted-foreground">{{ $t(`audit.actions["${entry.action}"]`) }}</span>
						{{ " " }}
						<span class="font-medium">{{ entry.targetName ?? auditChannel(guild, entry) }}</span>
					</p>
					<Hint :text="formatDateTime(entry.createdAt)">
						<span class="w-full cursor-help pl-9 text-sm text-muted-foreground sm:w-auto sm:pl-0">
							{{ formatRelative(entry.createdAt) }}
						</span>
					</Hint>
				</li>
			</ul>
		</section>
	</div>
</template>
