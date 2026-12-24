<script setup lang="ts">
import AppFooter from "@/components/layout/AppFooter.vue";
import AppHeader from "@/components/layout/AppHeader.vue";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useTheme } from "@/lib/theme";
import { useWinter } from "@/lib/winter";
import { ConfigProvider } from "reka-ui";
import { defineAsyncComponent } from "vue";
import { RouterView } from "vue-router";

const SnowScene = defineAsyncComponent(() => import("@/components/winter/SnowScene.vue"));

const { isDark } = useTheme();
const { active: isWinter } = useWinter();
</script>

<template>
	<!-- scrollbar-gutter already keeps the place of the scrollbar, reka-ui would pad for it again -->
	<ConfigProvider :scroll-body="false">
		<TooltipProvider :delay-duration="200">
			<div class="relative flex min-h-dvh flex-col">
				<AppHeader />
				<main class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:py-8">
					<RouterView v-slot="{ Component, route }">
						<component :is="Component" :key="route.path" />
					</RouterView>
				</main>
				<AppFooter />
				<SnowScene v-if="isWinter" />
			</div>
			<Toaster :theme="isDark ? 'dark' : 'light'" position="bottom-right" rich-colors />
		</TooltipProvider>
	</ConfigProvider>
</template>
