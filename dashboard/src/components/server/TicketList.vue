<script setup lang="ts">
import { closeTicket, getTicketList, reopenTicket } from "@/api";
import type { Ticket } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelative } from "@/lib/format";
import { getErrorMessage } from "@/plugins/axios";
import { ExternalLink } from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const props = defineProps<{ guildId: string }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const showClosed = ref(false);
const tickets = useQuery({
	queryKey: ["guild", props.guildId, "ticket-list", showClosed],
	queryFn: () => getTicketList(props.guildId, showClosed.value),
	refetchInterval: 60_000,
});

const refresh = () => queryClient.invalidateQueries({ queryKey: ["guild", props.guildId, "ticket-list"] });

const closing = ref<Ticket | null>(null);
const closeOpen = ref(false);
const reason = ref("");

const askClose = (ticket: Ticket) => {
	closing.value = ticket;
	reason.value = "";
	closeOpen.value = true;
};

const close = useMutation({
	mutationFn: (ticket: Ticket) => closeTicket(props.guildId, ticket.id, reason.value),
	onSuccess: () => {
		toast.success(t("tickets.closedToast"));
		closeOpen.value = false;
	},
	onError: error => toast.error(getErrorMessage(error)),
	onSettled: refresh,
});

const reopen = useMutation({
	mutationFn: (ticket: Ticket) => reopenTicket(props.guildId, ticket.id),
	onSuccess: () => toast.success(t("tickets.reopenedToast")),
	onError: error => toast.error(getErrorMessage(error)),
	onSettled: refresh,
});
</script>

<template>
	<section class="space-y-3">
		<div class="flex flex-wrap items-center gap-2">
			<h2 class="mr-auto hud-title text-lg">{{ $t("tickets.listTitle") }}</h2>
			<Button size="sm" :variant="showClosed ? 'outline' : 'default'" @click="showClosed = false">
				{{ $t("tickets.open") }}
			</Button>
			<Button size="sm" :variant="showClosed ? 'default' : 'outline'" @click="showClosed = true">
				{{ $t("tickets.closed") }}
			</Button>
		</div>

		<ErrorState v-if="tickets.isError.value" :error="tickets.error.value" @retry="tickets.refetch()" />
		<Skeleton v-else-if="tickets.isPending.value" class="h-24" />
		<EmptyState
			v-else-if="!tickets.data.value?.length"
			class="py-6"
			:title="showClosed ? $t('tickets.emptyClosed') : $t('tickets.emptyOpen')"
		/>

		<ul v-else class="hud-panel max-h-96 divide-y overflow-y-auto">
			<li v-for="ticket in tickets.data.value" :key="ticket.id" class="flex flex-wrap items-center gap-3 p-3">
				<UserAvatar :name="ticket.author.name" :src="ticket.author.avatar" class="size-8" />
				<div class="min-w-0 flex-1">
					<p class="truncate font-medium">{{ ticket.subject }}</p>
					<p class="text-xs text-muted-foreground">
						{{ ticket.author.name }} |
						{{ $t("tickets.openedAt", { time: formatRelative(ticket.createdAt) }) }}
						<template v-if="ticket.closedAt">
							| {{ $t("tickets.closedAt", { time: formatRelative(ticket.closedAt) }) }}
						</template>
						<template v-if="ticket.closedBy">
							| {{ $t("tickets.closedBy", { name: ticket.closedBy }) }}
						</template>
					</p>
				</div>
				<div class="flex gap-1">
					<Button as-child variant="ghost" size="icon-sm" :aria-label="$t('common.open')">
						<a :href="ticket.url" target="_blank" rel="noopener"><ExternalLink /></a>
					</Button>
					<Button
						v-if="ticket.closedAt"
						variant="outline"
						size="sm"
						:disabled="reopen.isPending.value"
						@click="reopen.mutate(ticket)"
					>
						{{ $t("tickets.reopen") }}
					</Button>
					<Button v-else variant="outline" size="sm" @click="askClose(ticket)">
						{{ $t("tickets.close") }}
					</Button>
				</div>
			</li>
		</ul>

		<ConfirmDialog
			v-model:open="closeOpen"
			:title="$t('tickets.closeTitle')"
			:description="$t('tickets.closeText')"
			:confirm-text="$t('tickets.close')"
			:loading="close.isPending.value"
			@confirm="closing && close.mutate(closing)"
		>
			<div class="space-y-2">
				<Label for="ticket-reason">{{ $t("tickets.reason") }}</Label>
				<Input id="ticket-reason" v-model="reason" maxlength="500" />
			</div>
		</ConfirmDialog>
	</section>
</template>
