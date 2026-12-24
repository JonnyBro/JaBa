import {
	ChartColumn,
	ChartSpline,
	Coins,
	Gamepad2,
	Gift,
	Hand,
	HandCoins,
	History,
	LayoutDashboard,
	Lightbulb,
	MessageSquare,
	Music,
	ScrollText,
	Settings,
	ShieldAlert,
	ShoppingBag,
	Smile,
	Star,
	Ticket,
	TrendingUp,
	TriangleAlert,
	Trophy,
	UserRound,
	Users,
	Volume2,
} from "@lucide/vue";
import type { Component } from "vue";

export type ServerTab = { name: string; label: string; icon: Component };
export type ServerTabGroup = { label: string; tabs: ServerTab[] };

export const MANAGE_GROUPS: ServerTabGroup[] = [
	{
		label: "server.groups.server",
		tabs: [
			{ name: "server", label: "server.tabs.overview", icon: LayoutDashboard },
			{ name: "server-settings", label: "server.tabs.settings", icon: Settings },
			{ name: "server-members", label: "server.tabs.members", icon: Users },
			{ name: "server-stats", label: "server.tabs.stats", icon: ChartSpline },
			{ name: "server-audit", label: "server.tabs.audit", icon: History },
		],
	},
	{
		label: "server.groups.moderation",
		tabs: [
			{ name: "server-warns", label: "server.tabs.warns", icon: TriangleAlert },
			{ name: "server-modlog", label: "server.tabs.modlog", icon: ScrollText },
			{ name: "server-honeypot", label: "server.tabs.honeypot", icon: ShieldAlert },
			{ name: "server-tickets", label: "server.tabs.tickets", icon: Ticket },
		],
	},
	{
		label: "server.groups.economy",
		tabs: [
			{ name: "server-economy-settings", label: "server.tabs.economySettings", icon: HandCoins },
			{ name: "server-shop", label: "server.tabs.shop", icon: ShoppingBag },
		],
	},
	{
		label: "server.groups.community",
		tabs: [
			{ name: "server-greetings", label: "server.tabs.greetings", icon: Hand },
			{ name: "server-levels", label: "server.tabs.levels", icon: TrendingUp },
			{ name: "server-temp-voice", label: "server.tabs.tempVoice", icon: Volume2 },
			{ name: "server-starboard", label: "server.tabs.starboard", icon: Star },
			{ name: "server-suggestions", label: "server.tabs.suggestions", icon: Lightbulb },
			{ name: "server-polls", label: "server.tabs.polls", icon: ChartColumn },
			{ name: "server-messages", label: "server.tabs.messages", icon: MessageSquare },
			{ name: "server-gameservers", label: "server.tabs.gameservers", icon: Gamepad2 },
			{ name: "server-emojis", label: "server.tabs.emojis", icon: Smile },
		],
	},
];
export const MEMBER_GROUP: ServerTabGroup = {
	label: "server.groups.general",
	tabs: [
		{ name: "server-profile", label: "server.tabs.profile", icon: UserRound },
		{ name: "server-economy", label: "server.tabs.economy", icon: Coins },
		{ name: "server-giveaways", label: "server.tabs.giveaways", icon: Gift },
		{ name: "server-music", label: "server.tabs.music", icon: Music },
		{ name: "server-leaderboard", label: "server.tabs.leaderboard", icon: Trophy },
	],
};
