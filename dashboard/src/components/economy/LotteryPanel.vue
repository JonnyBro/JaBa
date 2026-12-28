<script setup lang="ts">
import { buyTickets, endLottery, moveLottery } from "@/api";
import type { GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { useGuild } from "@/composables/useGuild";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { LoaderCircle } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { data: guild } = useGuild();
const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId, () => (count.value = 1));
const lockReason = useLockReason(() => props.economy);

const lottery = computed(() => props.economy.lottery!);
const current = computed(() => lottery.value.current);

// Vue turns number inputs into numbers, but an emptied one gives back ""
const count = ref<number | "">(1);
const left = computed(() => Math.max(0, lottery.value.maxTickets - (current.value?.mine ?? 0)));
const total = computed(() => Number(count.value) * lottery.value.ticketPrice);
const locked = computed(() => lockReason({ price: total.value, level: 0 }));
const valid = computed(
	() => Number.isInteger(count.value) && Number(count.value) >= 1 && Number(count.value) <= left.value,
);

const buy = () => {
	const tickets = Number(count.value);
	if (busy.value || !valid.value || locked.value) return;

	act(
		() => buyTickets(props.guildId, { count: tickets, price: lottery.value.ticketPrice }),
		t("economy.lottery.bought", { n: formatNumber(tickets) }),
	);
};

// Only those who can manage the server get the list of channels
const manageable = computed(() => (guild.value && "channels" in guild.value ? guild.value : null));

const askEnd = (action: "draw" | "cancel") => {
	const isAlone = action === "draw" && current.value?.members === 1;

	ask({
		title: t(`economy.lottery.${action}.title`),
		description: t(isAlone ? "economy.lottery.draw.alone" : `economy.lottery.${action}.confirm`),
		confirm: t(`economy.lottery.${action}.button`),
		run: () => endLottery(props.guildId, action),
		done: t(isAlone ? "economy.lottery.draw.returned" : `economy.lottery.${action}.done`),
	});
};

const channelId = computed({
	get: () => current.value?.channelId ?? null,
	set: id => {
		if (id && !busy.value) act(() => moveLottery(props.guildId, id), t("economy.lottery.moved"));
	},
});
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.lottery.title')" :subtitle="$t('economy.lottery.hint')" />

		<div v-if="current" class="grid grid-cols-2 gap-3 lg:grid-cols-4">
			<StatTile :label="$t('economy.lottery.prize')" :value="formatNumber(current.prize)" />
			<StatTile :label="$t('economy.lottery.sold')" :value="formatNumber(current.sold)" />
			<StatTile :label="$t('economy.lottery.members')" :value="formatNumber(current.members)" />
			<StatTile
				:label="$t('economy.lottery.mine')"
				:value="formatNumber(current.mine)"
				:hint="
					current.mine
						? $t('economy.lottery.chance', { n: Math.round((current.mine / current.sold) * 1000) / 10 })
						: undefined
				"
			/>
		</div>

		<form class="hud-panel max-w-xl space-y-4 p-4" @submit.prevent="buy">
			<div class="space-y-1 text-sm text-muted-foreground">
				<p v-if="current" class="text-base text-foreground">
					{{
						$t("economy.lottery.drawsAt", {
							time: formatRelative(current.drawsAt),
							date: formatDateTime(current.drawsAt),
						})
					}}
				</p>
				<p v-else class="text-base text-foreground">
					{{
						lottery.canStart
							? $t("economy.lottery.empty", { days: lottery.days }, lottery.days)
							: $t("economy.lottery.startInDiscord")
					}}
				</p>
				<p v-if="lottery.channel">{{ $t("economy.lottery.channel", { channel: `#${lottery.channel}` }) }}</p>
				<p>
					{{ $t("economy.lottery.rules", { n: formatNumber(lottery.ticketPrice), max: lottery.maxTickets }) }}
				</p>
				<p v-if="lottery.fee">{{ $t("economy.lottery.fee", { n: lottery.fee }) }}</p>
				<p v-if="lottery.last">
					{{ $t("economy.lottery.last", { name: lottery.last.name, n: formatNumber(lottery.last.prize) }) }}
				</p>
			</div>

			<template v-if="current || lottery.canStart">
				<p v-if="!left" class="text-sm">{{ $t("economy.lottery.limit") }}</p>
				<template v-else>
					<div class="space-y-2">
						<Label for="lottery-count">{{ $t("economy.lottery.count") }}</Label>
						<div class="flex gap-2">
							<Input
								id="lottery-count"
								v-model="count"
								type="number"
								min="1"
								:max="left"
								step="1"
								class="max-w-32"
							/>
							<Button type="submit" :disabled="busy || !valid || Boolean(locked)">
								<LoaderCircle v-if="busy" class="animate-spin" />
								{{ $t("economy.lottery.buy", { n: formatNumber(valid ? total : 0) }) }}
							</Button>
						</div>
					</div>
					<p v-if="valid && locked" class="text-sm text-destructive-foreground">{{ locked }}</p>
				</template>
			</template>
		</form>

		<div v-if="current && manageable" class="hud-panel max-w-xl space-y-3 p-4">
			<div>
				<h3 class="hud-title text-lg">{{ $t("economy.lottery.manage") }}</h3>
				<p class="text-sm text-muted-foreground">{{ $t("economy.lottery.manageHint") }}</p>
			</div>
			<div class="max-w-sm space-y-2">
				<Label for="lottery-channel">{{ $t("economy.lottery.resultChannel") }}</Label>
				<ChannelSelect id="lottery-channel" v-model="channelId" :channels="manageable.channels" />
			</div>
			<div class="flex flex-wrap gap-2">
				<Button variant="outline" :disabled="busy" @click="askEnd('draw')">
					{{ $t("economy.lottery.draw.button") }}
				</Button>
				<Button variant="destructive" :disabled="busy" @click="askEnd('cancel')">
					{{ $t("economy.lottery.cancel.button") }}
				</Button>
			</div>
		</div>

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
