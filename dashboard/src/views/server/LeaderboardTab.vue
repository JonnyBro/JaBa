<script setup lang="ts">
import { GUILD_LEADERBOARDS, type GuildInfo, type GuildLeaderboardType } from "@/api/types";
import GuildLeaderboard from "@/components/server/GuildLeaderboard.vue";
import { Button } from "@/components/ui/button";
import { ref } from "vue";

defineProps<{ guild: GuildInfo }>();

const type = ref<GuildLeaderboardType>("credits");
</script>

<template>
	<div class="space-y-4">
		<div class="flex flex-wrap gap-2">
			<Button
				v-for="t in GUILD_LEADERBOARDS"
				:key="t"
				:variant="type === t ? 'default' : 'outline'"
				size="sm"
				@click="type = t"
			>
				{{ $t(`leaderboard.${t}`) }}
			</Button>
		</div>

		<GuildLeaderboard :guild-id="guild.id" :type="type" />
	</div>
</template>
