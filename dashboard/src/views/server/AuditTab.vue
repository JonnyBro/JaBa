<script setup lang="ts">
import { getAudit } from "@/api";
import type { AuditEntry, GuildDetails } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import ErrorState from "@/components/common/ErrorState.vue";
import Hint from "@/components/common/Hint.vue";
import PaginationBar from "@/components/common/PaginationBar.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { AUDIT_SECTIONS, auditChanges, auditChannel } from "@/lib/audit";
import { formatDateTime, formatRelative } from "@/lib/format";
import { ExternalLink } from "@lucide/vue";
import { keepPreviousData, useQuery } from "@tanstack/vue-query";
import { computed, ref, watch } from "vue";

const PER_PAGE = 25;
// reka-ui selects can't hold an empty value
const ALL = "all";

const props = defineProps<{ guild: GuildDetails }>();

const page = ref(1);
const section = ref(ALL);
const actor = ref(ALL);
watch([section, actor], () => (page.value = 1));

const params = computed(() => ({
	page: page.value,
	limit: PER_PAGE,
	types: AUDIT_SECTIONS.find(s => s.label === section.value)?.types.join(","),
	actor: actor.value === ALL ? undefined : actor.value,
}));
const audit = useQuery({
	queryKey: ["guild", props.guild.id, "audit", params],
	queryFn: () => getAudit(props.guild.id, params.value),
	placeholderData: keepPreviousData,
});

const filtered = computed(() => section.value !== ALL || actor.value !== ALL);

const messageUrl = (entry: AuditEntry) => entry.details?.messageUrl as string | undefined;
const reason = (entry: AuditEntry) => entry.details?.reason as string | null | undefined;
</script>

<template>
	<div class="space-y-4">
		<div class="flex flex-col gap-2 sm:flex-row">
			<Select v-model="section">
				<SelectTrigger class="w-full sm:w-56" :aria-label="$t('audit.section')">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem :value="ALL">{{ $t("audit.allSections") }}</SelectItem>
					<SelectItem v-for="item in AUDIT_SECTIONS" :key="item.label" :value="item.label">
						{{ $t(item.label) }}
					</SelectItem>
				</SelectContent>
			</Select>
			<Select v-model="actor">
				<SelectTrigger class="w-full sm:w-56" :aria-label="$t('audit.actor')">
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem :value="ALL">{{ $t("audit.allActors") }}</SelectItem>
					<SelectItem v-for="item in audit.data.value?.actors" :key="item.id" :value="item.id">
						{{ item.name }}
					</SelectItem>
				</SelectContent>
			</Select>
		</div>

		<ErrorState v-if="audit.isError.value" :error="audit.error.value" @retry="audit.refetch()" />
		<div v-else-if="audit.isPending.value" class="space-y-2">
			<Skeleton v-for="i in 6" :key="i" class="h-14 w-full" />
		</div>
		<EmptyState
			v-else-if="!audit.data.value?.items.length"
			:title="$t(filtered ? 'audit.notFound' : 'audit.empty')"
			:description="filtered ? undefined : $t('audit.emptyText')"
		/>
		<template v-else>
			<ul class="hud-panel divide-y" :class="audit.isPlaceholderData.value && 'opacity-60'">
				<li v-for="entry in audit.data.value.items" :key="entry.id" class="flex flex-wrap gap-x-3 gap-y-1 p-3">
					<UserAvatar :name="entry.actorName" :src="entry.actorAvatar" class="size-8" />
					<div class="min-w-0 flex-1 space-y-1">
						<p>
							<span class="font-medium">{{ entry.actorName }}</span>
							{{ " " }}
							<span class="text-muted-foreground">{{ $t(`audit.actions["${entry.action}"]`) }}</span>
							<template v-if="entry.targetName">
								{{ " " }}
								<span class="font-medium">{{ entry.targetName }}</span>
							</template>
							<template v-else-if="auditChannel(guild, entry)">
								{{ " " }}
								<span class="font-medium">{{ auditChannel(guild, entry) }}</span>
							</template>
						</p>
						<ul
							v-if="auditChanges(guild, entry).length"
							class="text-sm wrap-anywhere text-muted-foreground"
						>
							<li v-for="change in auditChanges(guild, entry)" :key="change.label ?? ''">
								<template v-if="change.label">{{ change.label }}: </template>
								{{ change.from }} ->
								<span class="text-foreground">{{ change.to }}</span>
							</li>
						</ul>
						<p v-if="reason(entry)" class="text-sm text-muted-foreground">
							{{ $t("audit.reason", { reason: reason(entry) }) }}
						</p>
						<a
							v-if="messageUrl(entry)"
							:href="messageUrl(entry)"
							target="_blank"
							rel="noopener"
							class="inline-flex items-center gap-1 text-sm hover:text-hl"
						>
							<ExternalLink class="size-3.5" />
							{{ $t("audit.openMessage") }}
						</a>
					</div>
					<Hint :text="formatDateTime(entry.createdAt)">
						<span class="w-full shrink-0 cursor-help pl-11 text-sm text-muted-foreground sm:w-auto sm:pl-0">
							{{ formatRelative(entry.createdAt) }}
						</span>
					</Hint>
				</li>
			</ul>
			<PaginationBar v-model="page" :total="audit.data.value.total" :per-page="PER_PAGE" />
		</template>
	</div>
</template>
