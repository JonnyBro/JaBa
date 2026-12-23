<script setup lang="ts">
import type { GuildDetails, GuildRole, MessageBlock } from "@/api/types";
import ButtonsEditor from "@/components/server/ButtonsEditor.vue";
import MentionTextarea from "@/components/server/MentionTextarea.vue";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { attachmentKey } from "@/lib/message-files";
import { ArrowDown, ArrowUp, Image, Minus, MousePointerClick, Plus, Trash2, Type } from "@lucide/vue";

const MAX_GALLERY_ITEMS = 10;

const props = defineProps<{
	placeholder?: string;
	/** Suggests members and roles after @, channels after # */
	guild?: GuildDetails;
	/** Allows buttons that give these roles */
	roles?: GuildRole[];
	/** Names of the uploaded files galleries can point to */
	fileNames?: Record<string, string>;
}>();
const blocks = defineModel<MessageBlock[]>({ required: true });

const templates: Record<MessageBlock["type"], () => MessageBlock> = {
	text: () => ({ type: "text", content: "" }),
	separator: () => ({ type: "separator", divider: true, large: false }),
	gallery: () => ({ type: "gallery", urls: [""] }),
	buttons: () => ({ type: "buttons", buttons: [{ label: "", url: "" }] }),
};

const addButtons = [
	{ type: "text", icon: Type },
	{ type: "separator", icon: Minus },
	{ type: "gallery", icon: Image },
	{ type: "buttons", icon: MousePointerClick },
] as const;

const add = (type: MessageBlock["type"]) => blocks.value.push(templates[type]());
const remove = (index: number) => blocks.value.splice(index, 1);
const uploadedName = (url: string) => {
	const key = attachmentKey(url);
	return key && (props.fileNames?.[key] ?? key);
};

const move = (index: number, by: number) => {
	const [block] = blocks.value.splice(index, 1);
	blocks.value.splice(index + by, 0, block);
};
</script>

<template>
	<div class="space-y-4">
		<div v-for="(block, i) in blocks" :key="i" class="hud-panel space-y-3 p-3">
			<div class="flex items-center gap-1">
				<span class="mr-auto font-hud text-sm text-muted-foreground">
					{{ $t(`messages.blocks.${block.type}`) }}
				</span>
				<Button type="button" variant="ghost" size="icon-sm" :disabled="i === 0" @click="move(i, -1)">
					<ArrowUp />
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					:disabled="i === blocks.length - 1"
					@click="move(i, 1)"
				>
					<ArrowDown />
				</Button>
				<Button type="button" variant="ghost" size="icon-sm" @click="remove(i)">
					<Trash2 />
				</Button>
			</div>

			<MentionTextarea
				v-if="block.type === 'text'"
				v-model="block.content"
				:guild="guild"
				rows="4"
				maxlength="4000"
				:placeholder="placeholder ?? $t('messages.textPlaceholder')"
			/>

			<div v-else-if="block.type === 'separator'" class="flex flex-wrap gap-4">
				<Label class="flex items-center gap-2 font-normal">
					<input v-model="block.divider" type="checkbox" class="accent-hl" />
					{{ $t("messages.divider") }}
				</Label>
				<Label class="flex items-center gap-2 font-normal">
					<input v-model="block.large" type="checkbox" class="accent-hl" />
					{{ $t("messages.large") }}
				</Label>
			</div>

			<div v-else-if="block.type === 'gallery'" class="space-y-2">
				<div v-for="(url, j) in block.urls" :key="j" class="flex items-center gap-2">
					<span v-if="uploadedName(url)" class="min-w-0 flex-1 truncate px-3 text-sm">
						{{ uploadedName(url) }}
					</span>
					<Input v-else v-model="block.urls[j]" type="url" :placeholder="'https:\/\/...\/image.png'" />
					<Button type="button" variant="ghost" size="icon" @click="block.urls.splice(j, 1)">
						<Trash2 />
					</Button>
				</div>
				<Button
					type="button"
					variant="outline"
					size="sm"
					:disabled="block.urls.length >= MAX_GALLERY_ITEMS"
					@click="block.urls.push('')"
				>
					<Plus />
					{{ $t("messages.addImage") }}
				</Button>
			</div>

			<ButtonsEditor v-else-if="block.type === 'buttons'" v-model="block.buttons" :roles="roles" />
		</div>

		<div class="flex flex-wrap items-center gap-2">
			<Button
				v-for="item in addButtons"
				:key="item.type"
				type="button"
				variant="outline"
				size="sm"
				@click="add(item.type)"
			>
				<component :is="item.icon" />
				{{ $t(`messages.blocks.${item.type}`) }}
			</Button>
			<slot />
		</div>
	</div>
</template>
