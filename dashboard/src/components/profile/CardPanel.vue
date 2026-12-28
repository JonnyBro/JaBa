<script setup lang="ts">
import { applyCardStyle, cardSampleUrl, cardUrl } from "@/api";
import type { CardItem, CardStyle, CardTitle, GuildEconomy } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import SectionTitle from "@/components/common/SectionTitle.vue";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useEconomyAction, useLockReason } from "@/composables/useEconomy";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import { LoaderCircle, Lock } from "@lucide/vue";
import { refDebounced } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ guildId: string; economy: GuildEconomy }>();

const { t } = useI18n();
const { busy, act, ask, offer, offerOpen, acceptOffer } = useEconomyAction(props.guildId);
const lockReason = useLockReason(() => props.economy);

const card = computed(() => props.economy.card);
const draft = ref<CardStyle>({ ...card.value.style });
const saved = computed(() => JSON.stringify(card.value.style));
watch(saved, () => (draft.value = { ...card.value.style }));

const isChanged = computed(() => JSON.stringify(draft.value) !== saved.value);
const price = computed(() => {
	const { backgrounds, frames, titles, color } = card.value;
	const cost = (items: CardItem[], id: string | null) => {
		const item = items.find(entry => entry.id === id);
		return item && !item.owned ? item.price : 0;
	};

	return (
		cost(backgrounds, draft.value.background) +
		cost(frames, draft.value.frame) +
		cost(titles, draft.value.title) +
		(draft.value.color && !color.owned ? color.price : 0)
	);
});
const isEarnable = ({ owned, progress }: CardTitle) => !owned && !!progress;
const locked = computed(() => {
	const title = card.value.titles.find(item => item.id === draft.value.title);
	if (title && isEarnable(title)) return t("economy.card.locked");

	return price.value ? lockReason({ price: price.value, level: 0 }) : null;
});

// The color picker changes the color on every move of the mouse, and each preview is drawn by the bot
const preview = refDebounced(
	computed(() => cardUrl(props.guildId, draft.value)),
	200,
);

const pickFrame = (frame: string) => {
	// A frame can't be seen without a picture
	draft.value = { ...draft.value, frame, background: draft.value.background ?? "plain" };
};

const apply = () => {
	const style = { ...draft.value };
	const run = () => applyCardStyle(props.guildId, style);
	if (!price.value) return act(run, t("economy.card.applied"));

	ask({
		title: t("economy.card.buyTitle"),
		description: t("economy.itemConfirm", { n: formatNumber(price.value) }),
		confirm: t("economy.buy"),
		run,
		done: t("economy.card.applied"),
	});
};

const titleLabel = (title: CardTitle) => {
	if (!title.progress) return priceLabel(title);
	return title.owned
		? t("economy.card.earned")
		: `${formatNumber(title.progress.value)} / ${formatNumber(title.progress.target)}`;
};

const priceLabel = (item: CardItem) => {
	if (!item.price) return t("economy.card.free");
	return item.owned ? t("economy.card.owned") : formatNumber(item.price);
};
</script>

<template>
	<section class="space-y-6">
		<SectionTitle :title="$t('economy.card.title')" :subtitle="$t('economy.card.hint')" />

		<div class="hud-panel max-w-3xl space-y-3 p-4">
			<img
				v-if="draft.background"
				:src="preview"
				:alt="$t('economy.card.preview')"
				class="aspect-[25/7] w-full rounded-md bg-muted"
			/>
			<p v-else class="flex aspect-[25/7] items-center justify-center border border-dashed p-4 text-center">
				{{ $t("economy.card.noPicture") }}
			</p>

			<div class="flex flex-wrap items-center gap-2">
				<Button :disabled="busy || !isChanged || Boolean(locked)" @click="apply">
					<LoaderCircle v-if="busy" class="animate-spin" />
					{{ price ? $t("economy.card.buy", { n: formatNumber(price) }) : $t("economy.card.apply") }}
				</Button>
				<Button variant="ghost" :disabled="busy || !isChanged" @click="draft = { ...card.style }">
					{{ $t("economy.card.reset") }}
				</Button>
				<p v-if="isChanged && locked" class="text-sm text-destructive-foreground">{{ locked }}</p>
			</div>
		</div>

		<div class="space-y-3">
			<h3 class="hud-title text-lg">{{ $t("economy.card.background") }}</h3>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
				<button
					type="button"
					:aria-pressed="!draft.background"
					:class="
						cn(
							'hud-panel flex cursor-pointer flex-col p-2 text-left text-sm transition-colors hover:border-hl',
							!draft.background && 'border-hl',
						)
					"
					@click="draft = { ...draft, background: null }"
				>
					<span class="mb-2 aspect-[25/7] w-full rounded-sm border border-dashed" />
					{{ $t("economy.card.none") }}
				</button>
				<button
					v-for="item in card.backgrounds"
					:key="item.id"
					type="button"
					:aria-pressed="draft.background === item.id"
					:class="
						cn(
							'hud-panel cursor-pointer p-2 text-left text-sm transition-colors hover:border-hl',
							draft.background === item.id && 'border-hl',
						)
					"
					@click="draft = { ...draft, background: item.id }"
				>
					<img
						:src="cardSampleUrl('background', item.id)"
						alt=""
						loading="lazy"
						class="mb-2 aspect-[25/7] w-full rounded-sm"
					/>
					<span class="block">{{ $t(`economy.card.backgrounds.${item.id}`) }}</span>
					<span class="block text-muted-foreground">{{ priceLabel(item) }}</span>
				</button>
			</div>
		</div>

		<div class="space-y-3">
			<h3 class="hud-title text-lg">{{ $t("economy.card.frame") }}</h3>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
				<button
					v-for="item in card.frames"
					:key="item.id"
					type="button"
					:aria-pressed="draft.frame === item.id"
					:class="
						cn(
							'hud-panel flex cursor-pointer flex-col items-start gap-3 p-2 text-left text-sm transition-colors hover:border-hl sm:flex-row sm:items-center',
							draft.frame === item.id && 'border-hl',
						)
					"
					@click="pickFrame(item.id)"
				>
					<img :src="cardSampleUrl('frame', item.id)" alt="" loading="lazy" class="size-12 shrink-0" />
					<span class="min-w-0">
						<span class="block">{{ $t(`economy.card.frames.${item.id}`) }}</span>
						<span class="block text-muted-foreground">{{ priceLabel(item) }}</span>
					</span>
				</button>
			</div>
		</div>

		<div class="space-y-3">
			<h3 class="hud-title text-lg">{{ $t("economy.card.titleSection") }}</h3>
			<p class="text-sm text-muted-foreground">{{ $t("economy.card.titleHint") }}</p>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				<button
					type="button"
					:aria-pressed="!draft.title"
					:class="
						cn(
							'hud-panel cursor-pointer p-3 text-left text-sm transition-colors hover:border-hl',
							!draft.title && 'border-hl',
						)
					"
					@click="draft = { ...draft, title: null }"
				>
					{{ $t("economy.card.noTitle") }}
				</button>
				<button
					v-for="item in card.titles"
					:key="item.id"
					type="button"
					:aria-pressed="draft.title === item.id"
					:class="
						cn(
							'hud-panel flex cursor-pointer flex-col gap-1 p-3 text-left text-sm transition-colors hover:border-hl',
							draft.title === item.id && 'border-hl',
						)
					"
					@click="draft = { ...draft, title: item.id }"
				>
					<span class="flex items-start justify-between gap-2">
						<span>{{ item.emoji }} {{ $t(`economy.card.titles.${item.id}`) }}</span>
						<Lock v-if="isEarnable(item)" class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
					</span>
					<span v-if="item.progress" class="text-muted-foreground">
						{{ $t(`economy.card.conditions.${item.id}`, { target: item.progress.target }) }}
					</span>
					<span class="mt-auto text-muted-foreground">{{ titleLabel(item) }}</span>
					<span v-if="isEarnable(item)" class="h-1.5 w-full overflow-hidden rounded-full bg-muted">
						<span
							class="block h-full bg-hl"
							:style="{ width: `${Math.min(item.progress!.value / item.progress!.target, 1) * 100}%` }"
						/>
					</span>
				</button>
			</div>
		</div>

		<div class="space-y-3">
			<h3 class="hud-title text-lg">{{ $t("economy.card.color") }}</h3>
			<div class="hud-panel max-w-xl space-y-3 p-4">
				<div class="flex flex-wrap items-center gap-3">
					<Label for="card-color" class="sr-only">{{ $t("economy.card.color") }}</Label>
					<input
						id="card-color"
						type="color"
						:value="draft.color ?? card.defaultColor"
						class="h-9 w-14 cursor-pointer rounded-md border bg-card p-1"
						@input="draft = { ...draft, color: ($event.target as HTMLInputElement).value }"
					/>
					<Button
						variant="outline"
						size="sm"
						:disabled="!draft.color"
						@click="draft = { ...draft, color: null }"
					>
						{{ $t("economy.card.defaultColor") }}
					</Button>
				</div>
				<p class="text-sm text-muted-foreground">
					{{ $t("economy.card.colorHint") }}
					{{
						card.color.owned
							? $t("economy.card.colorOwned")
							: $t("economy.card.colorPrice", { n: formatNumber(card.color.price) })
					}}
				</p>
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
