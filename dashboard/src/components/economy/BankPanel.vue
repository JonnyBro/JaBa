<script setup lang="ts">
import { moveCredits } from "@/api";
import type { BankAction, GuildEconomy, Recipient } from "@/api/types";
import SectionTitle from "@/components/common/SectionTitle.vue";
import RecipientSelect from "@/components/economy/RecipientSelect.vue";
import TransactionList from "@/components/economy/TransactionList.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEconomyAction } from "@/composables/useEconomy";
import { formatNumber } from "@/lib/format";
import { LoaderCircle } from "@lucide/vue";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";

const ACTIONS: BankAction[] = ["deposit", "withdraw", "transfer"];

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const action = ref<BankAction>("deposit");
// Vue turns number inputs into numbers, but an emptied one gives back ""
const amount = ref<number | "">("");
const recipient = ref<Recipient | null>(null);

const { busy, act } = useEconomyAction(props.guildId, () => {
	amount.value = "";
	recipient.value = null;
});

const available = computed(() => (action.value === "deposit" ? props.economy.money : props.economy.bank));
const tooMuch = computed(() => Number(amount.value) > available.value);
const canSubmit = computed(
	() =>
		!busy.value &&
		Number.isSafeInteger(amount.value) &&
		Number(amount.value) > 0 &&
		!tooMuch.value &&
		(action.value !== "transfer" || Boolean(recipient.value)),
);

const submit = () => {
	if (!canSubmit.value) return;

	const kind = action.value;
	const credits = Number(amount.value);
	const target = kind === "transfer" ? recipient.value : null;

	act(
		() => moveCredits(props.guildId, kind, { amount: credits, userId: target?.id }),
		t(`economy.bankDone.${kind}`, { n: formatNumber(credits), name: target?.displayName }),
	);
};
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.bank')" :subtitle="$t('economy.bankHint')" />

		<div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
			<form class="hud-panel space-y-4 p-4" @submit.prevent="submit">
				<div class="flex flex-wrap gap-2">
					<Button
						v-for="name in ACTIONS"
						:key="name"
						type="button"
						size="sm"
						:variant="action === name ? 'default' : 'outline'"
						:disabled="busy"
						@click="action = name"
					>
						{{ $t(`economy.bankActions.${name}`) }}
					</Button>
				</div>

				<div v-if="action === 'transfer'" class="space-y-2">
					<Label for="bank-recipient">{{ $t("economy.recipient") }}</Label>
					<RecipientSelect id="bank-recipient" v-model="recipient" :guild-id="guildId" />
				</div>

				<div class="space-y-2">
					<Label for="bank-amount">{{ $t("economy.amount") }}</Label>
					<div class="flex gap-2">
						<Input id="bank-amount" v-model="amount" type="number" min="1" step="1" />
						<Button type="button" variant="outline" :disabled="!available" @click="amount = available">
							{{ $t("economy.all") }}
						</Button>
					</div>
					<p :class="tooMuch ? 'text-sm text-destructive-foreground' : 'text-sm text-muted-foreground'">
						{{ $t("economy.available", { n: formatNumber(available) }) }}
					</p>
				</div>

				<Button type="submit" :disabled="!canSubmit">
					<LoaderCircle v-if="busy" class="animate-spin" />
					{{ $t(`economy.bankActions.${action}`) }}
				</Button>
			</form>

			<TransactionList :transactions="economy.transactions" />
		</div>
	</section>
</template>
