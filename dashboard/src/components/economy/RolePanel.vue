<script setup lang="ts">
import { buyCustomRole, editCustomRole, extendCustomRole } from "@/api";
import type { GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/composables/useAuth";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatDateTime, formatNumber, formatRelative } from "@/lib/format";
import { LoaderCircle } from "@lucide/vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

const MAX_NAME = 32;
const DEFAULT_COLOR = "#5865f2";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { me } = useAuth();
const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId);
const lockReason = useLockReason(() => props.economy);

const role = computed(() => props.economy.role!);
const owned = computed(() => role.value.owned);
const terms = computed(() => ({ n: formatNumber(role.value.price), days: role.value.days }));
const locked = computed(() => lockReason({ price: role.value.price, level: 0 }));

const style = role.value.owned ?? role.value.last;
const name = ref(style?.name ?? "");
const color = ref(style?.color ?? DEFAULT_COLOR);

// The bot cleans the name up, so the saved one can differ from what was typed
watch([() => owned.value?.name, () => owned.value?.color], ([newName, newColor]) => {
	if (newName) name.value = newName;
	if (newColor) color.value = newColor;
});

const changed = computed(() => name.value.trim() !== owned.value?.name || color.value !== owned.value?.color);

const submit = () => {
	if (busy.value || !name.value.trim()) return;

	const body = { name: name.value, color: color.value };
	if (owned.value) return act(() => editCustomRole(props.guildId, body), t("economy.role.edited"));

	ask({
		title: t("economy.role.buyTitle", { name: name.value.trim() }),
		description: t("economy.role.buyConfirm", terms.value, role.value.days),
		confirm: t("economy.buy"),
		run: () => buyCustomRole(props.guildId, body),
		done: t("economy.role.created"),
	});
};

const askExtend = () =>
	ask({
		title: t("economy.role.extend", terms.value, role.value.days),
		description: t("economy.itemConfirm", terms.value),
		confirm: t("economy.role.extendButton"),
		run: () => extendCustomRole(props.guildId),
		done: t("economy.role.extended"),
	});
</script>

<template>
	<section class="space-y-4">
		<SectionTitle :title="$t('economy.role.title')" :subtitle="$t('economy.role.hint')" />

		<form class="hud-panel max-w-xl space-y-4 p-4" @submit.prevent="submit">
			<div class="flex gap-3">
				<div class="min-w-0 flex-1 space-y-2">
					<Label for="role-name">{{ $t("economy.role.name") }}</Label>
					<Input id="role-name" v-model="name" :maxlength="MAX_NAME" autocomplete="off" />
				</div>
				<div class="space-y-2">
					<Label for="role-color">{{ $t("economy.role.color") }}</Label>
					<input
						id="role-color"
						v-model="color"
						type="color"
						class="h-9 w-14 cursor-pointer rounded-md border bg-card p-1"
					/>
				</div>
			</div>

			<div class="space-y-2">
				<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
					<span class="font-medium" :style="{ color }">{{ me?.displayName }}</span>
					<span class="inline-flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1 text-sm">
						<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: color }" />
						<span class="truncate">{{ name.trim() || $t("economy.role.name") }}</span>
					</span>
				</div>
				<p class="text-xs text-muted-foreground">{{ $t("economy.role.colorHint") }}</p>
			</div>

			<p v-if="owned" class="text-sm text-muted-foreground">
				{{
					$t("economy.role.expires", {
						time: formatRelative(owned.expiresAt),
						date: formatDateTime(owned.expiresAt),
					})
				}}
			</p>
			<p class="text-sm text-muted-foreground">{{ $t("economy.role.price", terms, role.days) }}</p>
			<p v-if="locked" class="text-sm text-destructive-foreground">{{ locked }}</p>

			<div class="flex flex-wrap gap-2">
				<Button type="submit" :disabled="busy || !name.trim() || (owned ? !changed : Boolean(locked))">
					<LoaderCircle v-if="busy" class="animate-spin" />
					{{ $t(owned ? "common.save" : "economy.buy") }}
				</Button>
				<Button
					v-if="owned"
					type="button"
					variant="outline"
					:disabled="busy || Boolean(locked)"
					@click="askExtend"
				>
					{{ $t("economy.role.extendButton") }}
				</Button>
			</div>
		</form>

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
