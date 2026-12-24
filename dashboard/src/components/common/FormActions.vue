<script setup lang="ts">
import LeaveGuard from "@/components/common/LeaveGuard.vue";
import { Button } from "@/components/ui/button";
import { LoaderCircle, Save } from "@lucide/vue";

defineProps<{ dirty: boolean; saving: boolean }>();
defineEmits<{ reset: [] }>();
</script>

<template>
	<div
		class="-mx-2 flex flex-wrap items-center justify-end gap-2 rounded-md border p-2"
		:class="dirty ? 'sticky bottom-4 z-10 border-hl bg-card shadow-lg' : 'border-transparent'"
	>
		<p v-if="dirty" class="mr-auto pl-1 text-sm" role="status">{{ $t("common.unsaved") }}</p>
		<slot />
		<Button type="button" variant="ghost" :disabled="!dirty || saving" @click="$emit('reset')">
			{{ $t("common.cancel") }}
		</Button>
		<Button type="submit" :disabled="!dirty || saving">
			<LoaderCircle v-if="saving" class="animate-spin" />
			<Save v-else />
			{{ $t("common.save") }}
		</Button>

		<LeaveGuard :dirty="dirty" />
	</div>
</template>
