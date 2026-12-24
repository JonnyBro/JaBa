<script setup lang="ts">
import { buyTickets } from "@/api";
import type { GuildEconomy } from "@/api/types";
import SectionTitle from "@/components/common/SectionTitle.vue";
import StatTile from "@/components/common/StatTile.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { LoaderCircle } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { busy, act } = useEconomyAction(props.guildId, () => (count.value = 1));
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
						$t("economy.lottery.draw", {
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
					<p v-if="valid && locked" class="text-sm text-destructive">{{ locked }}</p>
				</template>
			</template>
		</form>
	</section>
</template>
