<script setup lang="ts">
import type { GuildDetails } from "@/api/types";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
	exportSettings,
	parseSettingsFile,
	prepareImport,
	type PreparedSection,
	type SectionName,
} from "@/lib/settings-file";
import { getErrorMessage } from "@/plugins/axios";
import { Download, LoaderCircle, Upload } from "@lucide/vue";
import { useMutation, useQueryClient } from "@tanstack/vue-query";
import { ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const LABELS: Record<SectionName, string> = {
	general: "settingsFile.general",
	warns: "server.tabs.warns",
	modlog: "server.tabs.modlog",
	honeypot: "server.tabs.honeypot",
	tickets: "server.tabs.tickets",
	greetings: "server.tabs.greetings",
	levels: "server.tabs.levels",
	economy: "server.tabs.economySettings",
	tempVoice: "server.tabs.tempVoice",
	starboard: "server.tabs.starboard",
	suggestions: "server.tabs.suggestions",
};

const props = defineProps<{ guild: GuildDetails }>();

const { t } = useI18n();
const queryClient = useQueryClient();

const input = useTemplateRef("input");
const open = ref(false);
const source = ref("");
const sections = ref<PreparedSection[]>([]);
const selected = ref<SectionName[]>([]);
const errors = ref<Partial<Record<SectionName, string>>>({});

const download = useMutation({
	mutationFn: () => exportSettings(props.guild),
	onSuccess: blob => {
		const link = document.createElement("a");
		link.href = URL.createObjectURL(blob);
		link.download = `jaba-${props.guild.name}.json`;
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 1000);
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const read = useMutation({
	mutationFn: async (picked: File) => {
		const file = parseSettingsFile(await picked.text());
		if (!file) throw new Error(t("settingsFile.wrongFile"));

		return { name: file.guild.name, sections: await prepareImport(props.guild, file) };
	},
	onSuccess: result => {
		source.value = result.name;
		sections.value = result.sections;
		selected.value = result.sections.map(section => section.name);
		errors.value = {};
		open.value = true;
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const pickFile = (event: Event) => {
	const target = event.target as HTMLInputElement;
	const file = target.files?.[0];

	// Otherwise picking the same file again doesn't fire the event
	target.value = "";
	if (file) read.mutate(file);
};

const apply = useMutation({
	mutationFn: async () => {
		errors.value = {};

		for (const section of sections.value.filter(s => selected.value.includes(s.name)))
			try {
				await section.save();
				sections.value = sections.value.filter(s => s.name !== section.name);
				selected.value = selected.value.filter(name => name !== section.name);
			} catch (error) {
				errors.value[section.name] = getErrorMessage(error);
			}
	},
	onSuccess: () => {
		if (Object.keys(errors.value).length) return toast.error(t("settingsFile.failed"));

		open.value = false;
		toast.success(t("settingsFile.imported"));
	},
	onSettled: () => queryClient.invalidateQueries({ queryKey: ["guild", props.guild.id] }),
});
</script>

<template>
	<section class="hud-panel space-y-4 p-4">
		<div class="space-y-1">
			<h2 class="hud-title text-lg">{{ $t("settingsFile.title") }}</h2>
			<p class="text-sm text-muted-foreground">{{ $t("settingsFile.hint") }}</p>
		</div>

		<div class="flex flex-wrap gap-2">
			<Button variant="outline" :disabled="download.isPending.value" @click="download.mutate()">
				<LoaderCircle v-if="download.isPending.value" class="animate-spin" />
				<Download v-else />
				{{ $t("settingsFile.export") }}
			</Button>
			<Button variant="outline" :disabled="read.isPending.value || apply.isPending.value" @click="input?.click()">
				<LoaderCircle v-if="read.isPending.value" class="animate-spin" />
				<Upload v-else />
				{{ $t("settingsFile.import") }}
			</Button>
			<input ref="input" type="file" accept=".json,application/json" class="hidden" @change="pickFile" />
		</div>

		<Dialog v-model:open="open">
			<DialogContent class="max-h-[90dvh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>{{ $t("settingsFile.importFrom", { name: source }) }}</DialogTitle>
					<DialogDescription>{{ $t("settingsFile.importText") }}</DialogDescription>
				</DialogHeader>

				<ul class="space-y-3">
					<li v-for="section in sections" :key="section.name" class="space-y-1">
						<Label class="flex items-center gap-2 font-normal">
							<input
								v-model="selected"
								type="checkbox"
								:value="section.name"
								:disabled="apply.isPending.value"
								class="accent-hl"
							/>
							{{ $t(LABELS[section.name]) }}
						</Label>
						<p v-if="section.missing.length" class="pl-6 text-xs wrap-break-word text-muted-foreground">
							{{ $t("settingsFile.missing", { names: section.missing.join(", ") }) }}
						</p>
						<p v-if="errors[section.name]" class="pl-6 text-xs wrap-break-word text-destructive-foreground">
							{{ errors[section.name] }}
						</p>
					</li>
				</ul>

				<DialogFooter>
					<Button variant="ghost" @click="open = false">{{ $t("common.cancel") }}</Button>
					<Button :disabled="!selected.length || apply.isPending.value" @click="apply.mutate()">
						<LoaderCircle v-if="apply.isPending.value" class="animate-spin" />
						{{ $t("settingsFile.apply") }}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</section>
</template>
