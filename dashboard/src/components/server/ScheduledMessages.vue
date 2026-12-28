<script setup lang="ts">
import { deleteScheduledMessage } from "@/api";
import type { GuildDetails, ScheduledMessage } from "@/api/types";
import ConfirmDialog from "@/components/common/ConfirmDialog.vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/format";
import { getErrorMessage } from "@/plugins/axios";
import { Pencil, Trash2 } from "@lucide/vue";
import { useMutation } from "@tanstack/vue-query";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const props = defineProps<{ guild: GuildDetails; items: ScheduledMessage[]; editingId?: string }>();
const emit = defineEmits<{ edit: [message: ScheduledMessage]; deleted: [id: string] }>();

const { t } = useI18n();

const deleting = ref<ScheduledMessage | null>(null);
const deleteOpen = ref(false);

const askDelete = (message: ScheduledMessage) => {
	deleting.value = message;
	deleteOpen.value = true;
};

const remove = useMutation({
	mutationFn: (id: string) => deleteScheduledMessage(props.guild.id, id),
	onSuccess: (_, id) => {
		toast.success(t("messages.unscheduled"));
		deleteOpen.value = false;
		emit("deleted", id);
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const channelName = (id: string) => props.guild.channels.find(channel => channel.id === id)?.name ?? "?";

const summary = ({ content, blocks, files }: ScheduledMessage) =>
	content || blocks.find(b => b.type === "text")?.content || files.map(f => f.name).join(", ") || "...";
</script>

<template>
	<div class="hud-panel divide-y">
		<p class="px-4 py-3 font-hud text-sm text-muted-foreground">{{ $t("messages.scheduledTitle") }}</p>
		<div
			v-for="item in items"
			:key="item.id"
			class="flex items-center gap-2 px-4 py-3"
			:class="item.id === editingId && 'opacity-60'"
		>
			<div class="min-w-0 flex-1 space-y-1">
				<p class="truncate">{{ summary(item) }}</p>
				<p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
					<span>#{{ channelName(item.channelId) }}</span>
					<span>{{ formatDateTime(item.sendAt) }}</span>
					<Badge v-if="item.repeat" variant="secondary">{{ $t(`messages.repeats.${item.repeat}`) }}</Badge>
					<Badge v-if="item.failed" variant="destructive">{{ $t("messages.notSent") }}</Badge>
				</p>
				<p v-if="item.error" class="text-xs text-destructive-foreground">{{ item.error }}</p>
			</div>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				:disabled="item.id === editingId"
				:aria-label="$t('common.edit')"
				@click="emit('edit', item)"
			>
				<Pencil />
			</Button>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				:aria-label="$t('common.delete')"
				@click="askDelete(item)"
			>
				<Trash2 />
			</Button>
		</div>
	</div>

	<ConfirmDialog
		v-model:open="deleteOpen"
		:title="$t('messages.unscheduleTitle')"
		:description="$t('messages.unscheduleText')"
		:confirm-text="$t('common.delete')"
		:loading="remove.isPending.value"
		@confirm="deleting && remove.mutate(deleting.id)"
	/>
</template>
