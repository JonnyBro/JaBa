<script setup lang="ts">
import { createPoll, deletePoll, endPoll, getPolls, getPollVoters } from "@/api";
import type { GuildDetails, Poll } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import ChannelSelect from "@/components/server/ChannelSelect.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/format";
import { getErrorMessage } from "@/plugins/axios";
import { ExternalLink, Flag, LoaderCircle, Plus, Trash2, Users, X } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { computed, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const UNITS = { minutes: 1, hours: 60, days: 24 * 60 } as const;
type Unit = keyof typeof UNITS;
const FLAGS = ["anonymous", "multiple", "hidden"] as const;
const MAX_OPTIONS = 10;

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const polls = useQuery({
	queryKey: ["guild", props.guild.id, "polls"],
	queryFn: () => getPolls(props.guild.id),
	refetchInterval: 30_000,
});

const refresh = () => queryClient.invalidateQueries({ queryKey: ["guild", props.guild.id, "polls"] });

const emptyForm = () => ({
	channelId: null as string | null,
	question: "",
	options: ["", ""],
	duration: 1 as number | "",
	unit: "days" as Unit,
	anonymous: false,
	multiple: false,
	hidden: false,
});

const form = reactive(emptyForm());
const formOpen = ref(false);
const filledOptions = computed(() => new Set(form.options.map(option => option.trim()).filter(Boolean)).size);

const openCreate = () => {
	Object.assign(form, emptyForm());
	formOpen.value = true;
};

const create = useMutation({
	mutationFn: () =>
		createPoll(props.guild.id, {
			channelId: form.channelId!,
			question: form.question,
			options: form.options,
			minutes: Number(form.duration) * UNITS[form.unit],
			anonymous: form.anonymous,
			multiple: form.multiple,
			hidden: form.hidden,
		}),
	onSuccess: ({ url }) => {
		toast.success(t("polls.created"), { action: { label: t("common.open"), onClick: () => window.open(url) } });
		formOpen.value = false;
		void refresh();
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const selected = ref<Poll | null>(null);
const endOpen = ref(false);
const deleteOpen = ref(false);
const votersOpen = ref(false);

const ask = (poll: Poll, action: "end" | "delete" | "voters") => {
	selected.value = poll;
	endOpen.value = action === "end";
	deleteOpen.value = action === "delete";
	votersOpen.value = action === "voters";
};

const end = useMutation({
	mutationFn: (poll: Poll) => endPoll(props.guild.id, poll.id),
	onSuccess: () => {
		toast.success(t("polls.endedToast"));
		endOpen.value = false;
	},
	onError: error => toast.error(getErrorMessage(error)),
	onSettled: refresh,
});

const remove = useMutation({
	mutationFn: (poll: Poll) => deletePoll(props.guild.id, poll.id),
	onSuccess: () => {
		toast.success(t("polls.deleted"));
		deleteOpen.value = false;
	},
	onError: error => toast.error(getErrorMessage(error)),
	onSettled: refresh,
});

const voters = useQuery({
	queryKey: computed(() => ["guild", props.guild.id, "poll-voters", selected.value?.id]),
	queryFn: () => getPollVoters(props.guild.id, selected.value!.id),
	enabled: () => votersOpen.value,
});

/** Shares are of the voters, the same as in Discord */
const share = (poll: Poll, votes: number) => (poll.voters ? Math.round((votes / poll.voters) * 100) : 0);
</script>

<template>
	<div class="space-y-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<p class="text-muted-foreground">{{ $t("polls.intro") }}</p>
			<Button @click="openCreate">
				<Plus />
				{{ $t("polls.add") }}
			</Button>
		</div>

		<ErrorState v-if="polls.isError.value" :error="polls.error.value" @retry="polls.refetch()" />
		<Skeleton v-else-if="polls.isPending.value" class="h-48" />
		<EmptyState
			v-else-if="!polls.data.value?.length"
			:title="$t('polls.empty')"
			:description="$t('polls.emptyText')"
		/>

		<ul v-else class="space-y-3">
			<li v-for="poll in polls.data.value" :key="poll.id" class="hud-panel space-y-3 p-4">
				<div class="flex flex-wrap items-start gap-3">
					<div class="min-w-0 flex-1 space-y-1">
						<p class="font-medium wrap-break-word">{{ poll.question }}</p>
						<p class="text-xs text-muted-foreground">
							#{{ poll.channel ?? "?" }} | {{ $t("polls.author", { name: poll.author }) }} |
							{{
								$t(poll.ended ? "polls.endedAt" : "polls.endsAt", { time: formatRelative(poll.endsAt) })
							}}
							| {{ $t("polls.voters", poll.voters) }}
						</p>
						<p class="flex flex-wrap gap-1">
							<Badge :variant="poll.ended ? 'outline' : 'secondary'">
								{{ poll.ended ? $t("polls.ended") : $t("polls.active") }}
							</Badge>
							<template v-for="flag in FLAGS" :key="flag">
								<Badge v-if="poll[flag]" variant="outline">{{ $t(`polls.${flag}`) }}</Badge>
							</template>
						</p>
					</div>

					<div class="flex flex-wrap gap-1">
						<Button v-if="poll.url" as-child variant="ghost" size="icon-sm" :aria-label="$t('common.open')">
							<a :href="poll.url" target="_blank" rel="noopener"><ExternalLink /></a>
						</Button>
						<Button
							v-if="poll.votersVisible && poll.voters"
							variant="outline"
							size="sm"
							@click="ask(poll, 'voters')"
						>
							<Users />
							{{ $t("polls.showVoters") }}
						</Button>
						<Button v-if="!poll.ended" variant="outline" size="sm" @click="ask(poll, 'end')">
							<Flag />
							{{ $t("polls.end") }}
						</Button>
						<Button
							variant="ghost"
							size="icon-sm"
							:aria-label="$t('common.delete')"
							@click="ask(poll, 'delete')"
						>
							<Trash2 />
						</Button>
					</div>
				</div>

				<ul class="space-y-2">
					<li v-for="(option, i) in poll.options" :key="i" class="space-y-1 text-sm">
						<p class="flex justify-between gap-3">
							<span class="min-w-0 wrap-break-word">{{ option.text }}</span>
							<span v-if="option.votes !== null" class="shrink-0 text-muted-foreground">
								{{ share(poll, option.votes) }}% | {{ $t("polls.votes", option.votes) }}
							</span>
						</p>
						<div v-if="option.votes !== null" class="h-2 overflow-hidden rounded-full bg-muted">
							<div class="h-full bg-hl" :style="{ width: `${share(poll, option.votes)}%` }" />
						</div>
					</li>
				</ul>
			</li>
		</ul>
	</div>

	<Dialog v-model:open="formOpen">
		<DialogContent class="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
			<DialogHeader>
				<DialogTitle>{{ $t("polls.addTitle") }}</DialogTitle>
				<DialogDescription>{{ $t("polls.formHint") }}</DialogDescription>
			</DialogHeader>

			<form id="poll-form" class="space-y-4" @submit.prevent="create.mutate()">
				<div class="space-y-2">
					<Label for="poll-channel">{{ $t("polls.channel") }}</Label>
					<ChannelSelect id="poll-channel" v-model="form.channelId" :channels="guild.channels" />
				</div>
				<div class="space-y-2">
					<Label for="poll-question">{{ $t("polls.question") }}</Label>
					<Input id="poll-question" v-model="form.question" maxlength="300" required />
				</div>

				<fieldset class="space-y-2">
					<legend class="mb-2 text-sm font-medium">{{ $t("polls.options") }}</legend>
					<div v-for="(_, i) in form.options" :key="i" class="flex gap-2">
						<Input
							v-model="form.options[i]"
							maxlength="100"
							:placeholder="$t('polls.option', { n: i + 1 })"
							:aria-label="$t('polls.option', { n: i + 1 })"
						/>
						<Button
							v-if="form.options.length > 2"
							type="button"
							variant="ghost"
							size="icon"
							:title="$t('polls.removeOption')"
							:aria-label="$t('polls.removeOption')"
							@click="form.options.splice(i, 1)"
						>
							<X />
						</Button>
					</div>
					<Button
						v-if="form.options.length < MAX_OPTIONS"
						type="button"
						variant="outline"
						size="sm"
						@click="form.options.push('')"
					>
						<Plus />
						{{ $t("polls.addOption") }}
					</Button>
				</fieldset>

				<div class="space-y-2">
					<Label for="poll-duration">{{ $t("polls.duration") }}</Label>
					<div class="flex gap-2">
						<Input id="poll-duration" v-model="form.duration" type="number" min="1" required />
						<Select v-model="form.unit">
							<SelectTrigger class="w-32 shrink-0">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem v-for="(_, unit) in UNITS" :key="unit" :value="unit">
									{{ $t(`giveaways.units.${unit}`) }}
								</SelectItem>
							</SelectContent>
						</Select>
					</div>
				</div>

				<div class="space-y-3">
					<Label v-for="flag in FLAGS" :key="flag" class="flex items-start gap-2 font-normal">
						<input v-model="form[flag]" type="checkbox" class="mt-0.5 accent-hl" />
						<span class="space-y-1">
							<span class="block">{{ $t(`polls.${flag}`) }}</span>
							<span class="block text-xs text-muted-foreground">{{ $t(`polls.${flag}Hint`) }}</span>
						</span>
					</Label>
				</div>
			</form>

			<DialogFooter>
				<Button variant="outline" @click="formOpen = false">{{ $t("common.cancel") }}</Button>
				<Button
					type="submit"
					form="poll-form"
					:disabled="!form.channelId || filledOptions < 2 || create.isPending.value"
				>
					<LoaderCircle v-if="create.isPending.value" class="animate-spin" />
					{{ $t("polls.start") }}
				</Button>
			</DialogFooter>
		</DialogContent>
	</Dialog>

	<Dialog v-model:open="votersOpen">
		<DialogContent class="max-h-[90dvh] overflow-y-auto">
			<DialogHeader>
				<DialogTitle>{{ $t("polls.votersTitle") }}</DialogTitle>
				<DialogDescription>{{ selected?.question }}</DialogDescription>
			</DialogHeader>
			<ErrorState v-if="voters.isError.value" :error="voters.error.value" @retry="voters.refetch()" />
			<Skeleton v-else-if="voters.isPending.value" class="h-32" />
			<div v-else class="space-y-4">
				<div v-for="(option, i) in voters.data.value" :key="i" class="space-y-2">
					<p class="text-sm font-medium wrap-break-word">{{ option.text }}</p>
					<p v-if="!option.total" class="text-sm text-muted-foreground">{{ $t("polls.nobody") }}</p>
					<ul v-else class="flex flex-wrap gap-x-3 gap-y-1.5 text-sm">
						<li v-for="voter in option.voters" :key="voter.id" class="flex min-w-0 items-center gap-1.5">
							<UserAvatar :name="voter.name" :src="voter.avatar" class="size-5" />
							<span class="truncate">{{ voter.name }}</span>
						</li>
						<li v-if="option.total > option.voters.length" class="text-muted-foreground">
							{{ $t("polls.more", { n: option.total - option.voters.length }) }}
						</li>
					</ul>
				</div>
			</div>
		</DialogContent>
	</Dialog>

	<ConfirmDialog
		v-model:open="endOpen"
		:title="$t('polls.endTitle')"
		:description="$t('polls.endText')"
		:confirm-text="$t('polls.end')"
		:destructive="false"
		:loading="end.isPending.value"
		@confirm="selected && end.mutate(selected)"
	/>
	<ConfirmDialog
		v-model:open="deleteOpen"
		:title="$t('polls.deleteTitle')"
		:description="$t('polls.deleteText')"
		:confirm-text="$t('common.delete')"
		:loading="remove.isPending.value"
		@confirm="selected && remove.mutate(selected)"
	/>
</template>
