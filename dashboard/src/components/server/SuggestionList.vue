<script setup lang="ts">
import { answerSuggestion, deleteSuggestion, getSuggestions } from "@/api";
import type { Suggestion, SuggestionStatus } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import PaginationBar from "@/components/common/PaginationBar.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/format";
import { getErrorMessage } from "@/plugins/axios";
import { ExternalLink, ThumbsDown, ThumbsUp, Trash2 } from "@lucide/vue";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const STATUSES: SuggestionStatus[] = ["open", "considered", "approved", "denied", "done"];
const PER_PAGE = 10;
const MAX_RESPONSE = 1000;

const props = defineProps<{ guildId: string }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const status = ref<SuggestionStatus>();
const page = ref(1);
watch(status, () => (page.value = 1));

const params = computed(() => ({ page: page.value, status: status.value }));
const suggestions = useQuery({
	queryKey: ["guild", props.guildId, "suggestions", params],
	queryFn: () => getSuggestions(props.guildId, params.value),
	placeholderData: keepPreviousData,
	refetchInterval: 60_000,
});

const refresh = () => queryClient.invalidateQueries({ queryKey: ["guild", props.guildId, "suggestions"] });

// Deleting the last one on a page would leave it empty
watch(
	() => suggestions.data.value,
	data => {
		if (data && !data.items.length && page.value > 1) page.value--;
	},
);

const selected = ref<Suggestion | null>(null);
const answerOpen = ref(false);
const deleteOpen = ref(false);
const newStatus = ref<SuggestionStatus>("open");
const response = ref("");

const askAnswer = (suggestion: Suggestion) => {
	selected.value = suggestion;
	newStatus.value = suggestion.status;
	response.value = suggestion.response ?? "";
	answerOpen.value = true;
};

const askDelete = (suggestion: Suggestion) => {
	selected.value = suggestion;
	deleteOpen.value = true;
};

const answer = useMutation({
	mutationFn: (id: string) =>
		answerSuggestion(props.guildId, id, { status: newStatus.value, response: response.value }),
	onSuccess: () => {
		toast.success(t("suggestions.answered"));
		answerOpen.value = false;
	},
	onError: error => toast.error(getErrorMessage(error)),
	onSettled: refresh,
});

const remove = useMutation({
	mutationFn: (id: string) => deleteSuggestion(props.guildId, id),
	onSuccess: () => {
		toast.success(t("suggestions.deleted"));
		deleteOpen.value = false;
	},
	onError: error => toast.error(getErrorMessage(error)),
	onSettled: refresh,
});
</script>

<template>
	<section class="space-y-3">
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="mr-auto hud-title text-lg">{{ $t("suggestions.listTitle") }}</h2>
			<Button size="sm" :variant="status ? 'outline' : 'default'" @click="status = undefined">
				{{ $t("suggestions.all") }}
			</Button>
			<Button
				v-for="name in STATUSES"
				:key="name"
				size="sm"
				:variant="status === name ? 'default' : 'outline'"
				@click="status = name"
			>
				{{ $t(`suggestions.status.${name}`) }}
			</Button>
		</div>

		<ErrorState v-if="suggestions.isError.value" :error="suggestions.error.value" @retry="suggestions.refetch()" />
		<Skeleton v-else-if="!suggestions.data.value" class="h-24" />
		<EmptyState v-else-if="!suggestions.data.value.items.length" class="py-6" :title="$t('suggestions.empty')" />

		<template v-else>
			<ul class="hud-panel divide-y" :class="suggestions.isPlaceholderData.value && 'opacity-60'">
				<li v-for="suggestion in suggestions.data.value.items" :key="suggestion.id" class="space-y-2 p-3">
					<div class="flex flex-wrap items-center gap-3">
						<UserAvatar :name="suggestion.author.name" :src="suggestion.author.avatar" class="size-8" />
						<div class="min-w-0 flex-1">
							<p class="truncate font-medium">#{{ suggestion.number }} {{ suggestion.author.name }}</p>
							<p class="text-xs text-muted-foreground">{{ formatRelative(suggestion.createdAt) }}</p>
						</div>
						<Badge variant="outline">{{ $t(`suggestions.status.${suggestion.status}`) }}</Badge>
						<span class="flex items-center gap-1 text-sm" :title="$t('suggestions.votesFor')">
							<ThumbsUp class="size-4" :aria-label="$t('suggestions.votesFor')" />{{ suggestion.up }}
						</span>
						<span class="flex items-center gap-1 text-sm" :title="$t('suggestions.votesAgainst')">
							<ThumbsDown class="size-4" :aria-label="$t('suggestions.votesAgainst')" />{{
								suggestion.down
							}}
						</span>
					</div>

					<p class="text-sm wrap-anywhere whitespace-pre-wrap">{{ suggestion.text }}</p>

					<div v-if="suggestion.response" class="border-l-2 pl-3 text-sm">
						<p class="text-xs text-muted-foreground">
							{{ $t("suggestions.responseBy", { name: suggestion.respondedBy }) }}
						</p>
						<p class="wrap-anywhere whitespace-pre-wrap">{{ suggestion.response }}</p>
					</div>

					<div class="flex justify-end gap-1">
						<Button
							v-if="suggestion.url"
							as-child
							variant="ghost"
							size="icon-sm"
							:aria-label="$t('common.open')"
						>
							<a :href="suggestion.url" target="_blank" rel="noopener"><ExternalLink /></a>
						</Button>
						<Button
							variant="ghost"
							size="icon-sm"
							:aria-label="$t('common.delete')"
							@click="askDelete(suggestion)"
						>
							<Trash2 />
						</Button>
						<Button variant="outline" size="sm" @click="askAnswer(suggestion)">
							{{ $t("suggestions.answer") }}
						</Button>
					</div>
				</li>
			</ul>
			<PaginationBar v-model="page" :total="suggestions.data.value.total" :per-page="PER_PAGE" />
		</template>

		<ConfirmDialog
			v-model:open="answerOpen"
			:title="$t('suggestions.answerTitle', { number: selected?.number })"
			:description="$t('suggestions.answerText')"
			:confirm-text="$t('common.save')"
			:destructive="false"
			:loading="answer.isPending.value"
			@confirm="selected && answer.mutate(selected.id)"
		>
			<div class="space-y-4">
				<div class="space-y-2">
					<Label for="suggestion-status">{{ $t("suggestions.statusLabel") }}</Label>
					<Select id="suggestion-status" v-model="newStatus">
						<SelectTrigger class="w-full"><SelectValue /></SelectTrigger>
						<SelectContent>
							<SelectItem v-for="name in STATUSES" :key="name" :value="name">
								{{ $t(`suggestions.status.${name}`) }}
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
				<div class="space-y-2">
					<Label for="suggestion-response">{{ $t("suggestions.response") }}</Label>
					<textarea
						id="suggestion-response"
						v-model="response"
						rows="4"
						:maxlength="MAX_RESPONSE"
						class="w-full resize-y rounded-md border border-input bg-card px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-hl"
					/>
				</div>
			</div>
		</ConfirmDialog>

		<ConfirmDialog
			v-model:open="deleteOpen"
			:title="$t('suggestions.deleteTitle', { number: selected?.number })"
			:description="$t('suggestions.deleteText')"
			:confirm-text="$t('common.delete')"
			:loading="remove.isPending.value"
			@confirm="selected && remove.mutate(selected.id)"
		/>
	</section>
</template>
