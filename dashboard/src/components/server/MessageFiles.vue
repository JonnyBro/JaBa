<script setup lang="ts">
import { Button } from "@/components/ui/button";
import { formatFileSize } from "@/lib/format";
import { MAX_FILES, MAX_FILES_SIZE, type MessageFile } from "@/lib/message-files";
import { FileText, Paperclip, Trash2 } from "@lucide/vue";
import { useTemplateRef } from "vue";

defineProps<{ files: MessageFile[] }>();
const emit = defineEmits<{ add: [files: File[]]; remove: [key: string] }>();

const input = useTemplateRef("input");

const onChange = () => {
	if (!input.value) return;

	emit("add", [...(input.value.files ?? [])]);
	// Otherwise picking the same file again doesn't fire the event
	input.value.value = "";
};
</script>

<template>
	<div class="hud-panel space-y-3 p-3">
		<div class="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				variant="outline"
				size="sm"
				:disabled="files.length >= MAX_FILES"
				@click="input?.click()"
			>
				<Paperclip />
				{{ $t("messages.addFiles") }}
			</Button>
			<input ref="input" type="file" multiple class="hidden" @change="onChange" />
			<p class="text-xs text-muted-foreground">
				{{ $t("messages.filesHint", { n: MAX_FILES, size: formatFileSize(MAX_FILES_SIZE) }) }}
			</p>
		</div>
		<ul v-if="files.length" class="space-y-1">
			<li v-for="file in files" :key="file.key" class="flex items-center gap-2 text-sm">
				<img v-if="file.image" :src="file.image" alt="" class="size-8 shrink-0 object-cover" />
				<FileText v-else class="mx-1.5 size-5 shrink-0 text-muted-foreground" />
				<span class="min-w-0 flex-1 truncate">{{ file.name }}</span>
				<span v-if="file.size !== null" class="text-xs text-muted-foreground">
					{{ formatFileSize(file.size) }}
				</span>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					:aria-label="$t('common.delete')"
					@click="emit('remove', file.key)"
				>
					<Trash2 />
				</Button>
			</li>
		</ul>
	</div>
</template>
