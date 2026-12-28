<script setup lang="ts">
import { cancelGoal, contributeToGoal, moveGoal } from "@/api";
import type { GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import PositionBadge from "@/components/common/PositionBadge.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import GoalForm from "@/components/economy/GoalForm.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { useGuild } from "@/composables/useGuild";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { LoaderCircle, Plus } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

const AMOUNTS = [100, 1000];

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { data: guild } = useGuild();
const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId, () => (amount.value = ""));
const lockReason = useLockReason(() => props.economy);

const goal = computed(() => props.economy.goal.current);
const bonus = computed(() => props.economy.goal.bonus);

// Vue turns number inputs into numbers, but an emptied one gives back ""
const amount = ref<number | "">("");
const room = computed(() =>
	goal.value ? Math.min(goal.value.target - goal.value.collected, goal.value.max - goal.value.mine) : 0,
);
const valid = computed(
	() => Number.isInteger(amount.value) && Number(amount.value) >= 1 && Number(amount.value) <= room.value,
);
const locked = computed(() => lockReason({ price: Number(amount.value), level: 0 }));

const give = () => {
	const credits = Number(amount.value);
	if (busy.value || !valid.value || locked.value) return;

	act(
		() => contributeToGoal(props.guildId, credits),
		t(credits === goal.value!.target - goal.value!.collected ? "economy.goal.reached" : "economy.goal.given", {
			n: formatNumber(credits),
		}),
	);
};

// Only those who can manage the server get the list of channels
const manageable = computed(() => (guild.value && "channels" in guild.value ? guild.value : null));
const formOpen = ref(false);

const askCancel = () =>
	ask({
		title: t("economy.goal.cancelTitle"),
		description: t("economy.goal.cancelConfirm"),
		confirm: t("economy.goal.cancel"),
		run: () => cancelGoal(props.guildId),
		done: t("economy.goal.cancelled"),
	});

const channelId = computed({
	get: () => goal.value?.channelId ?? null,
	set: id => {
		if (id && !busy.value) act(() => moveGoal(props.guildId, id), t("economy.goal.moved"));
	},
});
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.goal.title')" :subtitle="$t('economy.goal.hint')">
			<Button v-if="!goal && manageable" @click="formOpen = true">
				<Plus />
				{{ $t("economy.goal.create") }}
			</Button>
		</SectionTitle>

		<p v-if="bonus" class="hud-panel p-4 text-emerald-700 dark:text-emerald-400">
			{{ $t("economy.goal.bonus", { n: bonus.percent, time: formatRelative(bonus.until) }) }}
		</p>

		<EmptyState
			v-if="!goal"
			:title="$t('economy.goal.empty')"
			:description="$t(manageable ? 'economy.goal.emptyAdmin' : 'economy.goal.emptyText')"
		/>

		<div v-else class="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
			<div class="hud-panel space-y-4 p-4">
				<div class="space-y-2">
					<h3 class="hud-title text-lg wrap-anywhere">{{ goal.title }}</h3>
					<div class="h-3 overflow-hidden rounded-full bg-muted">
						<div
							class="h-full bg-hl transition-[width]"
							:style="{ width: `${(goal.collected / goal.target) * 100}%` }"
						/>
					</div>
					<p class="flex flex-wrap justify-between gap-x-4 font-hud">
						<span>{{ formatNumber(goal.collected) }} / {{ formatNumber(goal.target) }}</span>
						<span class="text-muted-foreground">
							{{ Math.floor((goal.collected / goal.target) * 100) }}%
						</span>
					</p>
				</div>

				<div class="space-y-1">
					<p class="font-medium">{{ $t("economy.goal.reward") }}</p>
					<ul class="list-disc space-y-1 pl-5 text-sm wrap-anywhere">
						<li v-if="goal.reward.percent">
							{{
								$t(
									"economy.goal.rewardBonus",
									{ percent: goal.reward.percent, days: goal.reward.days },
									goal.reward.days,
								)
							}}
						</li>
						<li v-if="goal.reward.role">
							{{ $t("economy.goal.rewardRole") }}
							<span :style="{ color: goal.reward.role.color }">{{ goal.reward.role.name }}</span>
						</li>
						<li v-if="goal.reward.text" class="whitespace-pre-line">{{ goal.reward.text }}</li>
					</ul>
				</div>

				<div class="space-y-1 text-sm text-muted-foreground">
					<p v-if="goal.endsAt">
						{{
							$t("economy.goal.ends", {
								time: formatRelative(goal.endsAt),
								date: formatDateTime(goal.endsAt),
							})
						}}
					</p>
					<p v-if="goal.max < goal.target">{{ $t("economy.goal.max", { n: formatNumber(goal.max) }) }}</p>
					<p v-if="goal.mine">{{ $t("economy.goal.mine", { n: formatNumber(goal.mine) }) }}</p>
				</div>

				<p v-if="room <= 0" class="text-sm">{{ $t("economy.goal.limit") }}</p>
				<form v-else class="space-y-2" @submit.prevent="give">
					<Label for="goal-amount">{{ $t("economy.goal.amount") }}</Label>
					<div class="flex flex-wrap gap-2">
						<Input
							id="goal-amount"
							v-model="amount"
							type="number"
							min="1"
							:max="room"
							step="1"
							class="max-w-36"
						/>
						<Button
							v-for="n in AMOUNTS.filter(n => n < room)"
							:key="n"
							type="button"
							variant="outline"
							@click="amount = n"
						>
							{{ formatNumber(n) }}
						</Button>
						<Button type="button" variant="outline" @click="amount = Math.min(room, economy.money)">
							{{ $t("economy.goal.most") }}
						</Button>
					</div>
					<p v-if="valid && locked" class="text-sm text-destructive-foreground">{{ locked }}</p>
					<p v-else-if="Number(amount) > room" class="text-sm text-destructive-foreground">
						{{ $t("economy.goal.tooMuch", { n: formatNumber(room) }) }}
					</p>
					<Button type="submit" :disabled="busy || !valid || Boolean(locked)">
						<LoaderCircle v-if="busy" class="animate-spin" />
						{{ $t("economy.goal.give") }}
					</Button>
				</form>
			</div>

			<div class="space-y-4">
				<div class="hud-panel space-y-3 p-4">
					<h3 class="hud-title text-lg">{{ $t("economy.goal.top") }}</h3>
					<p v-if="!goal.top.length" class="text-sm text-muted-foreground">{{ $t("economy.goal.noTop") }}</p>
					<ol v-else class="space-y-2">
						<li v-for="(entry, i) in goal.top" :key="entry.id" class="flex items-center gap-3">
							<PositionBadge :position="i + 1" class="w-8" />
							<UserAvatar :name="entry.name" :src="entry.avatar" class="size-7" />
							<span class="min-w-0 flex-1 truncate">{{ entry.name }}</span>
							<span class="font-hud">{{ formatNumber(entry.amount) }}</span>
						</li>
					</ol>
					<p v-if="goal.members > goal.top.length" class="text-sm text-muted-foreground">
						{{ $t("economy.goal.members", { n: goal.members }) }}
					</p>
				</div>

				<div v-if="manageable" class="hud-panel space-y-3 p-4">
					<div>
						<h3 class="hud-title text-lg">{{ $t("economy.lottery.manage") }}</h3>
						<p class="text-sm text-muted-foreground">{{ $t("economy.lottery.manageHint") }}</p>
					</div>
					<div class="space-y-2">
						<Label for="goal-channel">{{ $t("economy.goal.channel") }}</Label>
						<ChannelSelect id="goal-channel" v-model="channelId" :channels="manageable.channels" />
					</div>
					<Button variant="destructive" :disabled="busy" @click="askCancel">
						{{ $t("economy.goal.cancel") }}
					</Button>
				</div>
			</div>
		</div>

		<GoalForm v-if="manageable" v-model:open="formOpen" :guild="manageable" />
		<ConfirmDialog
			v-if="offer"
			v-model:open="offerOpen"
			:title="offer.title"
			:description="offer.description"
			:confirm-text="offer.confirm"
			:destructive="false"
			:loading="busy"
			@confirm="acceptOffer"
		/>
	</section>
</template>
