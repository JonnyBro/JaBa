import { getMe, loginUrl } from "@/api";
import { ME_QUERY_KEY } from "@/composables/useAuth";
import { i18n } from "@/i18n";
import { queryClient } from "@/plugins/query";
import { watch } from "vue";
import { createRouter, createWebHistory } from "vue-router";

declare module "vue-router" {
	interface RouteMeta {
		title?: string;
		requiresAuth?: boolean;
		requiresOwner?: boolean;
		section?: string;
		/** The view sets the title itself with usePageTitle */
		ownTitle?: boolean;
	}
}

const router = createRouter({
	history: createWebHistory(import.meta.env.BASE_URL),
	scrollBehavior: (to, from, saved) => {
		if (saved) return saved;
		if (to.hash) return { el: to.hash, behavior: "smooth", top: 80 };
		if (to.path === from.path) return false;
		return { top: 0 };
	},
	routes: [
		{
			path: "/",
			name: "home",
			component: () => import("@/views/HomeView.vue"),
		},
		{
			path: "/commands",
			name: "commands",
			component: () => import("@/views/CommandsView.vue"),
			meta: { title: "header.commands" },
		},
		{
			path: "/leaderboard",
			name: "leaderboard",
			component: () => import("@/views/LeaderboardView.vue"),
			meta: { title: "header.leaderboard" },
		},
		{
			path: "/profile",
			name: "profile",
			component: () => import("@/views/ProfileView.vue"),
			meta: { title: "userMenu.profile", requiresAuth: true },
		},
		{
			path: "/playlists",
			name: "playlists",
			component: () => import("@/views/PlaylistsView.vue"),
			meta: { title: "header.playlists", requiresAuth: true },
		},
		{
			path: "/servers",
			name: "servers",
			component: () => import("@/views/ServersView.vue"),
			meta: { title: "header.servers", requiresAuth: true },
		},
		{
			path: "/servers/:id",
			component: () => import("@/views/ServerView.vue"),
			meta: { requiresAuth: true, section: "servers", ownTitle: true },
			children: [
				{ path: "", name: "server", component: () => import("@/views/server/OverviewTab.vue") },
				{
					path: "settings",
					name: "server-settings",
					component: () => import("@/views/server/SettingsTab.vue"),
				},
				{
					path: "members",
					name: "server-members",
					component: () => import("@/views/server/MembersTab.vue"),
				},
				{
					path: "giveaways",
					name: "server-giveaways",
					component: () => import("@/views/server/GiveawaysTab.vue"),
				},
				{
					path: "greetings",
					name: "server-greetings",
					component: () => import("@/views/server/GreetingsTab.vue"),
				},
				{
					path: "levels",
					name: "server-levels",
					component: () => import("@/views/server/LevelsTab.vue"),
				},
				{
					path: "shop",
					name: "server-shop",
					component: () => import("@/views/server/ShopTab.vue"),
				},
				{
					path: "economy-settings",
					name: "server-economy-settings",
					component: () => import("@/views/server/EconomySettingsTab.vue"),
				},
				{
					path: "warns",
					name: "server-warns",
					component: () => import("@/views/server/WarnsTab.vue"),
				},
				{
					path: "modlog",
					name: "server-modlog",
					component: () => import("@/views/server/ModLogTab.vue"),
				},
				{
					path: "honeypot",
					name: "server-honeypot",
					component: () => import("@/views/server/HoneypotTab.vue"),
				},
				{
					path: "tickets",
					name: "server-tickets",
					component: () => import("@/views/server/TicketsTab.vue"),
				},
				{
					path: "temp-voice",
					name: "server-temp-voice",
					component: () => import("@/views/server/TempVoiceTab.vue"),
				},
				{
					path: "starboard",
					name: "server-starboard",
					component: () => import("@/views/server/StarboardTab.vue"),
				},
				{
					path: "suggestions",
					name: "server-suggestions",
					component: () => import("@/views/server/SuggestionsTab.vue"),
				},
				{
					path: "polls",
					name: "server-polls",
					component: () => import("@/views/server/PollsTab.vue"),
				},
				{
					path: "emojis",
					name: "server-emojis",
					component: () => import("@/views/server/EmojisTab.vue"),
				},
				{
					path: "messages",
					name: "server-messages",
					component: () => import("@/views/server/MessagesTab.vue"),
				},
				{
					path: "gameservers",
					name: "server-gameservers",
					component: () => import("@/views/server/GameServersTab.vue"),
				},
				{ path: "stats", name: "server-stats", component: () => import("@/views/server/StatsTab.vue") },
				{ path: "audit", name: "server-audit", component: () => import("@/views/server/AuditTab.vue") },
				{ path: "music", name: "server-music", component: () => import("@/views/server/MusicTab.vue") },
				{
					path: "profile",
					name: "server-profile",
					component: () => import("@/views/server/ProfileTab.vue"),
				},
				{
					path: "economy",
					name: "server-economy",
					// The style moved to the profile, old links should still open it
					beforeEnter: to =>
						to.query.section !== "card" ||
						({ name: "server-profile", params: to.params, query: to.query } as const),
					component: () => import("@/views/server/EconomyTab.vue"),
				},
				{
					path: "leaderboard",
					name: "server-leaderboard",
					component: () => import("@/views/server/LeaderboardTab.vue"),
				},
			],
		},
		{
			path: "/owner",
			component: () => import("@/views/OwnerView.vue"),
			meta: { requiresAuth: true, requiresOwner: true, section: "owner", ownTitle: true },
			children: [
				{ path: "", name: "owner", component: () => import("@/views/owner/OverviewTab.vue") },
				{ path: "servers", name: "owner-servers", component: () => import("@/views/owner/ServersTab.vue") },
				{ path: "lavalink", name: "owner-lavalink", component: () => import("@/views/owner/LavalinkTab.vue") },
				{ path: "stats", name: "owner-stats", component: () => import("@/views/owner/StatsTab.vue") },
				{
					path: "blacklist",
					name: "owner-blacklist",
					component: () => import("@/views/owner/BlacklistTab.vue"),
				},
				{ path: "logs", name: "owner-logs", component: () => import("@/views/owner/LogsTab.vue") },
			],
		},
		{
			path: "/:pathMatch(.*)*",
			name: "not-found",
			component: () => import("@/views/NotFoundView.vue"),
			meta: { title: "notFound.text" },
		},
	],
});

router.beforeEach(async to => {
	if (!to.meta.requiresAuth) return;

	const me = await queryClient
		.fetchQuery({ queryKey: ME_QUERY_KEY, queryFn: getMe, staleTime: 60_000 })
		.catch(() => null);

	if (!me) {
		window.location.href = loginUrl(to.fullPath);
		return false;
	}

	if (to.meta.requiresOwner && !me.owner)
		return { name: "not-found", params: { pathMatch: to.path.slice(1).split("/") } };
});

const updateTitle = () => {
	const { title, ownTitle } = router.currentRoute.value.meta;
	if (ownTitle) return;

	document.title = title ? `${i18n.global.t(title)} | JaBa` : "JaBa";
};

router.afterEach(updateTitle);
watch(i18n.global.locale, updateTitle);

export default router;
