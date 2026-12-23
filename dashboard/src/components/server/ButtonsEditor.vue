<script setup lang="ts">
import type { GuildRole, MessageButton } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Link, Trash2, UserPlus } from "@lucide/vue";
import { computed } from "vue";

const MAX_BUTTONS = 5;

const props = defineProps<{
	/** Roles members can take with a button, without them only links can be added */
	roles?: GuildRole[];
}>();
const buttons = defineModel<MessageButton[]>({ required: true });

const isFull = computed(() => buttons.value.length >= MAX_BUTTONS);
const hasRoleButtons = computed(() => buttons.value.some(b => "roleId" in b));

const pickRole = (button: MessageButton, roleId: string) => {
	if (!("roleId" in button)) return;

	button.roleId = roleId;
	if (!button.label.trim()) button.label = props.roles?.find(r => r.id === roleId)?.name.slice(0, 80) ?? "";
};
</script>

<template>
	<div class="space-y-2">
		<div v-for="(button, i) in buttons" :key="i" class="grid grid-cols-[1fr_1.5fr_auto] gap-2">
			<Input v-model="button.label" maxlength="80" :placeholder="$t('messages.buttonLabel')" />
			<Select
				v-if="'roleId' in button"
				:model-value="button.roleId"
				@update:model-value="pickRole(button, String($event))"
			>
				<SelectTrigger class="w-full min-w-0" :aria-label="$t('messages.pickRole')">
					<SelectValue :placeholder="$t('messages.pickRole')" />
				</SelectTrigger>
				<SelectContent>
					<SelectItem v-for="role in roles" :key="role.id" :value="role.id">
						<span class="size-2.5 shrink-0 rounded-full" :style="{ backgroundColor: role.color }" />
						<span class="truncate">{{ role.name }}</span>
					</SelectItem>
				</SelectContent>
			</Select>
			<Input v-else v-model="button.url" type="url" :placeholder="'https:\/\/...'" />
			<Button
				type="button"
				variant="ghost"
				size="icon"
				:aria-label="$t('common.delete')"
				@click="buttons.splice(i, 1)"
			>
				<Trash2 />
			</Button>
		</div>
		<div class="flex flex-wrap gap-2">
			<Button
				type="button"
				variant="outline"
				size="sm"
				:disabled="isFull"
				@click="buttons.push({ label: '', url: '' })"
			>
				<Link />
				{{ $t("messages.addLink") }}
			</Button>
			<Button
				v-if="roles"
				type="button"
				variant="outline"
				size="sm"
				:disabled="isFull"
				@click="buttons.push({ label: '', roleId: '' })"
			>
				<UserPlus />
				{{ $t("messages.addRole") }}
			</Button>
		</div>
		<p v-if="hasRoleButtons" class="text-xs text-muted-foreground">{{ $t("messages.roleHint") }}</p>
	</div>
</template>
