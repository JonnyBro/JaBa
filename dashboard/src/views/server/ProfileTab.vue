<script setup lang="ts">
import { cardUrl, getGuildProfile, getProfile } from "@/api";
import type { GuildInfo } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import ProfileEditor from "@/components/profile/ProfileEditor.vue";
import ProfileStyle from "@/components/profile/ProfileStyle.vue";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRouteQuery } from "@/composables/useRouteQuery";
import { currentLocale } from "@/i18n";
import { formatDate, formatDateTime, formatMinutes, formatNumber } from "@/lib/format";
import { useQuery } from "@tanstack/vue-query";
import { computed } from "vue";

const props = defineProps<{ guild: GuildInfo }>();

const guildProfile = useQuery({
	queryKey: ["guild", props.guild.id, "me"],
	queryFn: () => getGuildProfile(props.guild.id),
});
const profile = useQuery({ queryKey: ["profile"], queryFn: getProfile });

const data = computed(() => guildProfile.data.value);
const levelShare = computed(() => (data.value ? Math.min(data.value.exp / data.value.nextLevelExp, 1) : 0));

// Others see only the day and month when the year is hidden, so the owner sees the same here
const birthdate = computed(() => {
	const user = profile.data.value;
	if (!user?.birthdate) return null;
	if (!user.hideAge) return formatDate(user.birthdate);

	return new Intl.DateTimeFormat(currentLocale.value, { day: "numeric", month: "long" }).format(user.birthdate);
});

// Counters nobody has started yet would only take up space
const activity = computed(() => {
	const { voice = 0, stream = 0, camera = 0, invites = 0 } = data.value?.activity ?? {};

	return [
		{ id: "voice", value: voice && formatMinutes(voice) },
		{ id: "stream", value: stream && formatMinutes(stream) },
		{ id: "camera", value: camera && formatMinutes(camera) },
		{ id: "invites", value: invites && formatNumber(invites) },
	].filter(entry => entry.value);
});

const ranks = computed(() => [
	{ id: "level", place: data.value?.ranks?.level },
	{ id: "credits", place: data.value?.ranks?.credits },
]);

const section = useRouteQuery("section", "about");
const isStyling = computed(() => section.value === "card");
</script>

<template>
	<div class="space-y-6">
		<div class="flex flex-wrap gap-2">
			<Button size="sm" :variant="isStyling ? 'outline' : 'default'" @click="section = 'about'">
				{{ $t("myProfile.about") }}
			</Button>
			<Button size="sm" :variant="isStyling ? 'default' : 'outline'" @click="section = 'card'">
				{{ $t("economy.card.title") }}
			</Button>
		</div>

		<ProfileStyle v-if="isStyling" :guild-id="guild.id" />
		<!-- Only hidden, so the text typed in the editor stays -->
		<div v-show="!isStyling">
			<ErrorState
				v-if="guildProfile.isError.value"
				:error="guildProfile.error.value"
				@retry="guildProfile.refetch()"
			/>
			<Skeleton v-else-if="guildProfile.isPending.value" class="h-96" />

			<div v-else-if="data" class="space-y-8">
				<img
					v-if="data.hasCard && !isStyling"
					:src="cardUrl(guild.id)"
					:alt="$t('economy.card.title')"
					class="aspect-25/7 w-full max-w-3xl rounded-md border"
				/>

				<section class="hud-panel hud-edge flex items-center gap-4 p-4">
					<UserAvatar :name="data.displayName" :src="data.avatar" class="size-16" />
					<div class="min-w-0 space-y-1">
						<h2 class="truncate font-hud text-3xl">{{ data.displayName }}</h2>
						<p v-if="profile.data.value?.bio" class="text-sm whitespace-pre-line italic">
							{{ profile.data.value.bio }}
						</p>
						<p class="flex flex-wrap gap-x-4 text-sm text-muted-foreground">
							<span>{{ $t("myProfile.rep", { n: formatNumber(data.rep) }) }}</span>
							<span v-if="birthdate">{{ $t("myProfile.birthdate", { date: birthdate }) }}</span>
							<span v-if="data.joinedAt">{{
								$t("myProfile.joined", { date: formatDate(data.joinedAt) })
							}}</span>
						</p>
					</div>
				</section>

				<section class="hud-panel space-y-3 p-4">
					<h3 class="hud-title text-lg">{{ $t("myProfile.level", { n: data.level }) }}</h3>
					<div class="h-2 overflow-hidden rounded-full bg-muted">
						<div class="h-full bg-hl" :style="{ width: `${levelShare * 100}%` }" />
					</div>
					<p class="text-sm text-muted-foreground">
						{{
							$t("myProfile.exp", { exp: formatNumber(data.exp), next: formatNumber(data.nextLevelExp) })
						}}
					</p>
				</section>

				<section class="grid grid-cols-2 gap-3 lg:grid-cols-4">
					<StatTile
						v-for="{ id, place } in ranks"
						:key="id"
						:label="$t(`myProfile.${id}Rank`)"
						:value="place ? `#${place}` : '-'"
						:hint="data.ranks ? $t('myProfile.ofTotal', { n: data.ranks.total }) : undefined"
					/>
					<StatTile
						v-for="{ id, value } in activity"
						:key="id"
						:label="$t(`myProfile.activity.${id}`)"
						:value="value"
						:hint="id === 'invites' ? $t('myProfile.activity.invitesHint') : undefined"
					/>
				</section>

				<section class="space-y-4">
					<SectionTitle :title="$t('myProfile.warns')" />
					<EmptyState v-if="!data.warns.length" :title="$t('myProfile.warnsEmpty')" />
					<ul v-else class="hud-panel divide-y">
						<li v-for="warn in data.warns" :key="warn.id" class="space-y-0.5 px-3 py-2 text-sm">
							<p>{{ warn.reason || $t("myProfile.noReason") }}</p>
							<p class="text-xs text-muted-foreground">
								#{{ warn.id }} | {{ formatDateTime(warn.createdAt) }}
							</p>
						</li>
					</ul>
				</section>

				<section class="space-y-4">
					<SectionTitle :title="$t('myProfile.shared')" :subtitle="$t('myProfile.sharedHint')" />
					<ProfileEditor />
				</section>
			</div>
		</div>
	</div>
</template>
