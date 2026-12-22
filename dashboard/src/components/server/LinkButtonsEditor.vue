<script setup lang="ts">
import type { LinkButton } from "@/api/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Trash2 } from "@lucide/vue";

const MAX_BUTTONS = 5;

const buttons = defineModel<LinkButton[]>({ required: true });
</script>

<template>
	<div class="space-y-2">
		<div v-for="(button, i) in buttons" :key="i" class="grid grid-cols-[1fr_1.5fr_auto] gap-2">
			<Input v-model="button.label" maxlength="80" :placeholder="$t('messages.buttonLabel')" />
			<Input v-model="button.url" type="url" :placeholder="'https:\/\/...'" />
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
		<Button
			type="button"
			variant="outline"
			size="sm"
			:disabled="buttons.length >= MAX_BUTTONS"
			@click="buttons.push({ label: '', url: '' })"
		>
			<Plus />
			{{ $t("messages.addButton") }}
		</Button>
	</div>
</template>
