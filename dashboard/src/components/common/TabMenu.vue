<script setup lang="ts">
import { Button } from "@/components/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ChevronDown } from "@lucide/vue";
import { type Component, computed } from "vue";
import { useRoute } from "vue-router";

type Tab = { name: string; label: string; icon: Component };

const props = defineProps<{ groups: { label?: string; tabs: Tab[] }[] }>();

const route = useRoute();
const current = computed(() => props.groups.flatMap(group => group.tabs).find(tab => tab.name === route.name));
</script>

<template>
	<!-- DropdownMenu renders no element, so a class passed here would be lost without the div -->
	<div>
		<DropdownMenu>
			<DropdownMenuTrigger as-child>
				<Button variant="outline" class="w-full justify-start font-hud">
					<component :is="current.icon" v-if="current" />
					<span class="truncate">{{ $t(current?.label ?? "header.menu") }}</span>
					<ChevronDown class="ml-auto" />
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent class="w-(--reka-dropdown-menu-trigger-width)">
				<template v-for="group in groups" :key="group.label">
					<DropdownMenuLabel
						v-if="group.label"
						class="text-xs font-normal tracking-wide text-muted-foreground uppercase"
					>
						{{ $t(group.label) }}
					</DropdownMenuLabel>
					<DropdownMenuItem v-for="tab in group.tabs" :key="tab.name" as-child>
						<RouterLink
							:to="{ name: tab.name, params: route.params }"
							:class="cn('py-2 font-hud', tab === current && 'bg-muted/50 text-hl')"
						>
							<component :is="tab.icon" />
							{{ $t(tab.label) }}
						</RouterLink>
					</DropdownMenuItem>
				</template>
			</DropdownMenuContent>
		</DropdownMenu>
	</div>
</template>
