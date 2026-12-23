<script setup lang="ts">
import { getRecipients } from "@/api";
import type { Recipient } from "@/api/types";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { refDebounced } from "@vueuse/core";
import { X } from "@lucide/vue";
import { ref } from "vue";

const props = defineProps<{ guildId: string; id?: string }>();
const recipient = defineModel<Recipient | null>({ required: true });

const query = ref("");
const search = refDebounced(query, 200);
const found = useQuery({
	queryKey: ["guild", props.guildId, "recipients", search],
	queryFn: () => getRecipients(props.guildId, search.value),
	enabled: () => !recipient.value,
	placeholderData: keepPreviousData,
});

const pick = (member: Recipient) => {
	recipient.value = member;
	query.value = "";
};
</script>

<template>
	<div v-if="recipient" class="flex items-center gap-2 border px-3 py-1.5">
		<UserAvatar :name="recipient.displayName" :src="recipient.avatar" class="size-6" />
		<span class="truncate">{{ recipient.displayName }}</span>
		<span class="truncate text-sm text-muted-foreground">{{ recipient.username }}</span>
		<Button
			type="button"
			variant="ghost"
			size="icon-sm"
			class="ml-auto"
			:title="$t('economy.changeRecipient')"
			:aria-label="$t('economy.changeRecipient')"
			@click="recipient = null"
		>
			<X />
		</Button>
	</div>

	<div v-else class="space-y-2">
		<Input :id="id" v-model="query" autocomplete="off" :placeholder="$t('economy.findMember')" />
		<ul v-if="found.data.value?.length" class="max-h-56 overflow-y-auto border">
			<li v-for="member in found.data.value" :key="member.id">
				<button
					type="button"
					class="flex w-full items-center gap-2 px-3 py-1.5 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
					@click="pick(member)"
				>
					<UserAvatar :name="member.displayName" :src="member.avatar" class="size-6" />
					<span class="truncate">{{ member.displayName }}</span>
					<span class="ml-auto truncate text-sm text-muted-foreground">{{ member.username }}</span>
				</button>
			</li>
		</ul>
		<p v-else-if="found.isSuccess.value" class="text-sm text-muted-foreground">{{ $t("economy.noMembers") }}</p>
	</div>
</template>
