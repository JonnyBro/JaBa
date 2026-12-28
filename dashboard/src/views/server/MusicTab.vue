<script setup lang="ts">
import {
	getPlaylists,
	musicAction,
	musicClear,
	musicFilter,
	musicMove,
	musicPlay,
	musicPlayPlaylist,
	musicRemove,
	musicSaveQueue,
	musicSeek,
	musicVolume,
} from "@/api";
import { MUSIC_FILTERS, type GuildInfo, type MusicFilter, type PlayerAction } from "@/api/types";
import EmptyState from "@/components/common/EmptyState.vue";
import Hint from "@/components/common/Hint.vue";
import UserAvatar from "@/components/common/UserAvatar.vue";
import LyricsPanel from "@/components/server/LyricsPanel.vue";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useMusic } from "@/composables/useMusic";
import { formatDuration, formatTrackTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/plugins/axios";
import {
	ArrowDown,
	ArrowUp,
	Infinity as InfinityIcon,
	ListMusic,
	ListPlus,
	LoaderCircle,
	MessageSquareText,
	MicVocal,
	Pause,
	Play,
	Repeat,
	Repeat1,
	Save,
	Shuffle,
	SkipBack,
	SkipForward,
	SlidersHorizontal,
	Square,
	Trash2,
	Volume2,
	WifiOff,
} from "@lucide/vue";
import { useMutation, useQuery, useQueryClient } from "@tanstack/vue-query";
import { useStorage } from "@vueuse/core";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";

const SOURCES = ["auto", "ytm", "yt", "sp", "ym", "sc"] as const;

const props = defineProps<{ guild: GuildInfo }>();

const { t } = useI18n();
const guildId = computed(() => props.guild.id);
const { state, connected, position } = useMusic(guildId);

const active = computed(() => (state.value?.active ? state.value : null));
const canControl = computed(() => Boolean(active.value?.canControl));
const canStart = computed(() => state.value?.active === false && state.value.canStart);
// Adding tracks stays open to everyone in the channel, the DJ role only limits the controls
const canAdd = computed(() =>
	Boolean(state.value && (state.value.active ? state.value.canControl || state.value.djOnly : state.value.canStart)),
);

const run = useMutation({
	mutationFn: (request: () => Promise<unknown>) => request(),
	onError: error => toast.error(getErrorMessage(error)),
});

const act = (action: PlayerAction) => run.mutate(() => musicAction(guildId.value, action));
const toggleFilter = (name: MusicFilter | "reset") => run.mutate(() => musicFilter(guildId.value, name));

const volume = ref(100);
watch(
	() => active.value?.volume,
	value => value !== undefined && (volume.value = value),
	{ immediate: true },
);
const commitVolume = () => run.mutate(() => musicVolume(guildId.value, volume.value));

const progress = computed(() => {
	const track = active.value?.current;
	if (!track || track.isStream || !track.duration) return 0;

	return Math.min(100, (position.value / track.duration) * 100);
});

const seek = (event: MouseEvent) => {
	const track = active.value?.current;
	if (!canControl.value || !track || track.isStream) return;

	const bar = event.currentTarget as HTMLElement;
	const ratio = (event.clientX - bar.getBoundingClientRect().left) / bar.offsetWidth;

	run.mutate(() => musicSeek(guildId.value, Math.round(track.duration * Math.min(Math.max(ratio, 0), 1))));
};

const query = ref("");
const source = ref<(typeof SOURCES)[number]>("auto");
const playNext = ref(false);

const add = useMutation({
	mutationFn: () =>
		musicPlay(guildId.value, {
			query: query.value,
			source: source.value === "auto" ? undefined : source.value,
			next: playNext.value,
		}),
	onSuccess: ({ added, title }) => {
		query.value = "";
		toast.success(added > 1 ? t("music.addedMany", { n: added, title }) : t("music.added", { title }));
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const playlists = useQuery({ queryKey: ["playlists"], queryFn: getPlaylists });
const playlistId = ref<string>();
const shufflePlaylist = ref(false);

watch(
	() => playlists.data.value?.items,
	items => {
		if (!items?.some(p => p.id === playlistId.value)) playlistId.value = items?.[0]?.id;
	},
	{ immediate: true },
);

const playPlaylist = useMutation({
	mutationFn: () =>
		musicPlayPlaylist(guildId.value, { playlistId: playlistId.value!, shuffle: shufflePlaylist.value }),
	onSuccess: ({ added, unavailable, title }) => {
		toast.success(t("music.addedMany", { n: added, title }));
		if (unavailable) toast.warning(t("playlists.filesUnavailable", { n: unavailable }));
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const queryClient = useQueryClient();
const saveOpen = ref(false);
const saveTarget = ref("new");
const saveName = ref("");

const openSave = () => {
	const items = playlists.data.value?.items ?? [];
	saveTarget.value = items.length < (playlists.data.value?.max ?? 0) ? "new" : (items[0]?.id ?? "new");
	saveName.value = "";
	saveOpen.value = true;
};

const saveQueue = useMutation({
	mutationFn: () =>
		musicSaveQueue(
			guildId.value,
			saveTarget.value === "new" ? { name: saveName.value } : { playlistId: saveTarget.value },
		),
	onSuccess: async ({ added, skipped, title }) => {
		saveOpen.value = false;
		toast.success(t("music.savedToPlaylist", { n: added, title }));
		if (skipped) toast.warning(t("playlists.skipped", { n: skipped }));
		await queryClient.invalidateQueries({ queryKey: ["playlists"] });
		await queryClient.invalidateQueries({ queryKey: ["playlist"] });
	},
	onError: error => toast.error(getErrorMessage(error)),
});

const showLyrics = useStorage("jaba-lyrics", false);
const trackKey = computed(() => {
	const track = active.value?.current;
	return track ? [track.title, track.author, track.duration, track.uri].join("|") : "";
});
const seekTo = (ms: number) => run.mutate(() => musicSeek(guildId.value, ms));

const repeatLabel = computed(() => t(`music.repeat.${active.value?.repeatMode ?? "off"}`));
</script>

<template>
	<div class="space-y-6">
		<p
			v-if="state && !connected"
			class="flex items-center gap-2 border border-destructive/60 px-3 py-2 text-sm text-destructive-foreground"
		>
			<WifiOff class="size-4" />
			{{ $t("music.reconnecting") }}
		</p>

		<Skeleton v-if="!state" class="h-48" />

		<template v-else>
			<p v-if="active && !canControl" class="border border-dashed px-3 py-2 text-sm text-muted-foreground">
				<template v-if="active.djOnly">{{ $t("music.djOnly") }}</template>
				<template v-else-if="active.voiceChannel">
					{{ $t("music.joinToControl", { channel: active.voiceChannel.name }) }}
				</template>
				<template v-else>{{ $t("music.cantControl") }}</template>
			</p>

			<section v-if="active" class="hud-panel hud-edge grid grid-cols-1 gap-4 p-4 sm:grid-cols-[10rem_1fr]">
				<img
					v-if="active.current.artworkUrl"
					:src="active.current.artworkUrl"
					alt=""
					class="aspect-square w-full max-w-40 object-cover"
				/>
				<div v-else class="flex aspect-square max-w-40 items-center justify-center bg-muted font-hud text-4xl">
					♪
				</div>

				<div class="flex min-w-0 flex-col gap-3">
					<div class="min-w-0">
						<p class="font-hud text-sm text-muted-foreground">
							{{ active.paused ? $t("music.paused") : $t("music.playing") }}
							<template v-if="active.voiceChannel"> | 🔊 {{ active.voiceChannel.name }}</template>
						</p>
						<a
							v-if="active.current.uri"
							:href="active.current.uri"
							target="_blank"
							rel="noopener"
							class="block truncate font-hud text-2xl hover:text-hl"
						>
							{{ active.current.title }}
						</a>
						<p v-else class="truncate font-hud text-2xl">{{ active.current.title }}</p>
						<p class="truncate text-muted-foreground">
							{{ active.current.author }}
							<template v-if="active.current.source"> | {{ active.current.source }}</template>
						</p>
						<p
							v-if="active.current.requester"
							class="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground"
						>
							<UserAvatar
								:name="active.current.requester.name"
								:src="active.current.requester.avatar"
								class="size-5"
							/>
							{{ $t("music.requestedBy", { name: active.current.requester.name }) }}
						</p>
					</div>

					<div class="space-y-1">
						<div
							:class="cn('hud-bar', canControl && !active.current.isStream && 'cursor-pointer')"
							@click="seek"
						>
							<span :style="{ width: `${progress}%` }" />
						</div>
						<div class="flex justify-between font-hud text-sm text-muted-foreground">
							<span>{{ formatTrackTime(position) }}</span>
							<span>{{
								active.current.isStream ? "LIVE" : formatTrackTime(active.current.duration)
							}}</span>
						</div>
					</div>

					<div class="flex flex-wrap items-center gap-1">
						<Button
							variant="ghost"
							size="icon"
							:disabled="!canControl || !active.hasPrevious"
							:aria-label="$t('music.back')"
							@click="act('back')"
						>
							<SkipBack />
						</Button>
						<Button
							size="icon"
							:disabled="!canControl"
							:aria-label="$t('music.pause')"
							@click="act('pause')"
						>
							<Play v-if="active.paused" />
							<Pause v-else />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							:disabled="!canControl"
							:aria-label="$t('music.skip')"
							@click="act('skip')"
						>
							<SkipForward />
						</Button>
						<Button
							variant="ghost"
							size="icon"
							:disabled="!canControl"
							:aria-label="$t('music.stop')"
							@click="act('stop')"
						>
							<Square />
						</Button>

						<span class="mx-1 h-6 border-l" />

						<Hint :text="repeatLabel">
							<Button
								variant="ghost"
								size="icon"
								:class="active.repeatMode !== 'off' && 'text-hl'"
								:disabled="!canControl"
								:aria-label="repeatLabel"
								@click="act('loop')"
							>
								<Repeat1 v-if="active.repeatMode === 'track'" />
								<Repeat v-else />
							</Button>
						</Hint>
						<Hint :text="$t('music.shuffle')">
							<Button variant="ghost" size="icon" :disabled="!canControl" @click="act('shuffle')">
								<Shuffle />
							</Button>
						</Hint>
						<Hint :text="$t('music.autoplay')">
							<Button
								variant="ghost"
								size="icon"
								:class="active.autoplay && 'text-hl'"
								:disabled="!canControl"
								@click="act('autoplay')"
							>
								<InfinityIcon />
							</Button>
						</Hint>
						<Hint v-if="active.voiceStatus !== null" :text="$t('music.voiceStatus')">
							<Button
								variant="ghost"
								size="icon"
								:class="active.voiceStatus && 'text-hl'"
								:disabled="!canControl"
								:aria-pressed="active.voiceStatus"
								@click="act('status')"
							>
								<MessageSquareText />
							</Button>
						</Hint>

						<Hint :text="$t('music.lyrics.title')">
							<Button
								variant="ghost"
								size="icon"
								:class="showLyrics && 'text-hl'"
								:aria-pressed="showLyrics"
								@click="showLyrics = !showLyrics"
							>
								<MicVocal />
							</Button>
						</Hint>

						<label class="ml-auto flex items-center gap-2 font-hud text-sm">
							<Volume2 class="size-4 text-muted-foreground" />
							<input
								v-model.number="volume"
								type="range"
								min="0"
								:max="active.maxVolume"
								step="5"
								class="w-28 accent-hl"
								:disabled="!canControl"
								@change="commitVolume"
							/>
							<span class="w-8 text-right">{{ volume }}</span>
						</label>
					</div>

					<div class="flex flex-wrap items-center gap-1.5">
						<SlidersHorizontal class="mr-1 size-4 text-muted-foreground" />
						<Button
							v-for="name in MUSIC_FILTERS"
							:key="name"
							size="sm"
							:variant="active.filters.includes(name) ? 'default' : 'outline'"
							:aria-pressed="active.filters.includes(name)"
							:disabled="!canControl"
							@click="toggleFilter(name)"
						>
							{{ $t(`music.filters.${name}`) }}
						</Button>
						<Button
							v-if="active.filters.length"
							size="sm"
							variant="ghost"
							:disabled="!canControl"
							@click="toggleFilter('reset')"
						>
							{{ $t("music.filters.reset") }}
						</Button>
					</div>
				</div>
			</section>

			<EmptyState
				v-else
				:title="$t('music.nothing')"
				:description="canStart ? $t('music.nothingText') : $t('music.joinToStart')"
			/>

			<LyricsPanel
				v-if="active && showLyrics"
				:guild-id="guildId"
				:track-key="trackKey"
				:position="position"
				:can-seek="canControl && !active.current.isStream"
				@seek="seekTo"
			/>

			<form class="hud-panel flex flex-col gap-2 p-3 sm:flex-row sm:items-center" @submit.prevent="add.mutate()">
				<Input
					v-model="query"
					maxlength="500"
					:placeholder="$t('music.addPlaceholder')"
					:disabled="!canAdd"
					class="sm:flex-1"
				/>
				<Select v-model="source" :disabled="!canAdd">
					<SelectTrigger class="w-full sm:w-40">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem v-for="s in SOURCES" :key="s" :value="s">{{ $t(`music.sources.${s}`) }}</SelectItem>
					</SelectContent>
				</Select>
				<Label class="flex items-center gap-2 font-normal">
					<input v-model="playNext" type="checkbox" class="accent-hl" :disabled="!canAdd" />
					{{ $t("music.next") }}
				</Label>
				<Button type="submit" :disabled="!canAdd || !query.trim() || add.isPending.value">
					<LoaderCircle v-if="add.isPending.value" class="animate-spin" />
					<ListPlus v-else />
					{{ $t("music.add") }}
				</Button>
			</form>

			<form
				v-if="playlists.data.value?.items.length"
				class="hud-panel flex flex-col gap-2 p-3 sm:flex-row sm:items-center"
				@submit.prevent="playPlaylist.mutate()"
			>
				<Select v-model="playlistId" :disabled="!canAdd">
					<SelectTrigger class="w-full sm:min-w-0 sm:flex-1">
						<SelectValue :placeholder="$t('music.pickPlaylist')" />
					</SelectTrigger>
					<SelectContent>
						<SelectItem v-for="p in playlists.data.value.items" :key="p.id" :value="p.id">
							{{ p.name }} | {{ $t("playlists.tracks", { n: p.trackCount }) }}
						</SelectItem>
					</SelectContent>
				</Select>
				<Label class="flex items-center gap-2 font-normal">
					<input v-model="shufflePlaylist" type="checkbox" class="accent-hl" :disabled="!canAdd" />
					{{ $t("music.shufflePlaylist") }}
				</Label>
				<Button type="submit" :disabled="!canAdd || !playlistId || playPlaylist.isPending.value">
					<LoaderCircle v-if="playPlaylist.isPending.value" class="animate-spin" />
					<ListMusic v-else />
					{{ $t("music.playPlaylist") }}
				</Button>
				<Button variant="ghost" as-child>
					<RouterLink :to="{ name: 'playlists', query: playlistId ? { id: playlistId } : {} }">
						{{ $t("music.managePlaylists") }}
					</RouterLink>
				</Button>
			</form>
			<p v-else-if="playlists.data.value" class="text-sm text-muted-foreground">
				{{ $t("music.noPlaylists") }}
				<RouterLink :to="{ name: 'playlists' }" class="text-hl hover:underline">
					{{ $t("music.managePlaylists") }}
				</RouterLink>
			</p>

			<section v-if="active" class="space-y-3">
				<div class="flex items-end justify-between gap-2">
					<h2 class="hud-title">{{ $t("music.queue") }}</h2>
					<div class="flex items-center gap-3">
						<Button variant="ghost" size="sm" :disabled="!playlists.data.value" @click="openSave">
							<Save />
							{{ $t("music.saveQueue") }}
						</Button>
						<span class="font-hud text-sm text-muted-foreground">
							{{
								$t("music.queueInfo", {
									n: active.queueTotal,
									time: formatDuration(active.queueDuration),
								})
							}}
						</span>
						<Button
							v-if="active.queueTotal"
							variant="ghost"
							size="sm"
							:disabled="!canControl"
							@click="run.mutate(() => musicClear(guildId))"
						>
							<Trash2 />
							{{ $t("music.clear") }}
						</Button>
					</div>
				</div>

				<p v-if="!active.queue.length" class="text-muted-foreground">{{ $t("music.emptyQueue") }}</p>

				<ol v-else class="hud-panel divide-y">
					<li
						v-for="(track, i) in active.queue"
						:key="`${i}-${track.uri}`"
						class="flex items-center gap-3 px-3 py-2"
					>
						<span class="w-6 text-right font-hud text-sm text-muted-foreground">{{ i + 1 }}</span>
						<img
							v-if="track.artworkUrl"
							:src="track.artworkUrl"
							alt=""
							class="size-10 shrink-0 object-cover"
						/>
						<div class="min-w-0 flex-1">
							<p class="truncate">{{ track.title }}</p>
							<p class="truncate text-sm text-muted-foreground">
								{{ track.author }}
								<template v-if="track.source"> | {{ track.source }}</template>
								<template v-if="track.requester"> | {{ track.requester.name }}</template>
							</p>
						</div>
						<span class="font-hud text-sm text-muted-foreground">
							{{ track.isStream ? "LIVE" : formatTrackTime(track.duration) }}
						</span>
						<div v-if="canControl" class="flex">
							<Button
								variant="ghost"
								size="icon-sm"
								:disabled="i === 0"
								@click="run.mutate(() => musicMove(guildId, i, i - 1))"
							>
								<ArrowUp />
							</Button>
							<Button
								variant="ghost"
								size="icon-sm"
								:disabled="i === active.queue.length - 1"
								@click="run.mutate(() => musicMove(guildId, i, i + 1))"
							>
								<ArrowDown />
							</Button>
							<Button variant="ghost" size="icon-sm" @click="run.mutate(() => musicRemove(guildId, i))">
								<Trash2 />
							</Button>
						</div>
					</li>
				</ol>
				<p v-if="active.queueTotal > active.queue.length" class="text-sm text-muted-foreground">
					{{ $t("music.more", { n: active.queueTotal - active.queue.length }) }}
				</p>
			</section>
		</template>
		<Dialog v-model:open="saveOpen">
			<DialogContent>
				<DialogHeader>
					<DialogTitle>{{ $t("music.saveQueue") }}</DialogTitle>
					<DialogDescription>{{ $t("music.saveQueueText") }}</DialogDescription>
				</DialogHeader>

				<form id="save-queue" class="space-y-4" @submit.prevent="saveQueue.mutate()">
					<Select v-model="saveTarget">
						<SelectTrigger class="w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem
								value="new"
								:disabled="
									(playlists.data.value?.items.length ?? 0) >= (playlists.data.value?.max ?? 0)
								"
							>
								{{ $t("music.newPlaylist") }}
							</SelectItem>
							<SelectItem v-for="p in playlists.data.value?.items" :key="p.id" :value="p.id">
								{{ p.name }} | {{ $t("playlists.tracks", { n: p.trackCount }) }}
							</SelectItem>
						</SelectContent>
					</Select>
					<Input
						v-if="saveTarget === 'new'"
						v-model="saveName"
						maxlength="50"
						:placeholder="$t('playlists.newPlaceholder')"
					/>
				</form>

				<DialogFooter>
					<Button variant="outline" @click="saveOpen = false">{{ $t("common.cancel") }}</Button>
					<Button
						type="submit"
						form="save-queue"
						:disabled="(saveTarget === 'new' && !saveName.trim()) || saveQueue.isPending.value"
					>
						<LoaderCircle v-if="saveQueue.isPending.value" class="animate-spin" />
						<Save v-else />
						{{ $t("common.save") }}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	</div>
</template>
