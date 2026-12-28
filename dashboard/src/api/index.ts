import { api, type Response } from "@/plugins/axios";
import type {
	ActivityStats,
	BankAction,
	BlacklistEntry,
	BotCommand,
	CardStyle,
	BotSettings,
	BotStats,
	CommandStats,
	CronTaskInfo,
	Economy,
	EconomySettings,
	EconomyStats,
	GameServer,
	GameServerHistory,
	GameServerInput,
	GameServerPreview,
	GameServerRange,
	GameServerTest,
	GiveawayInput,
	GreetingKind,
	GreetingMessage,
	GreetingSettings,
	GuildDetails,
	GuildEconomySettings,
	GuildGiveaways,
	GoalInput,
	GuildAudit,
	GuildGreetings,
	GuildLevels,
	GuildInfo,
	GuildLeaderboardType,
	GuildOverview,
	GuildProfile,
	GuildScheduledMessages,
	InventoryEntry,
	GuildListItem,
	GuildMember,
	GuildMemberDetails,
	GuildEconomy,
	GuildEmojis,
	GuildGameServers,
	GuildHoneypot,
	GuildModLog,
	GuildSettings,
	GuildStarboard,
	GuildTempVoice,
	GuildWarns,
	GuildRole,
	GuildShop,
	GuildTickets,
	GuildStanding,
	LavalinkInfo,
	LavalinkNodeMetrics,
	LevelSettings,
	Me,
	MemberSort,
	MessageInput,
	MessageSchedule,
	MigrationInfo,
	ModerationAction,
	HoneypotSettings,
	ModLogSettings,
	MusicFilter,
	MusicLyrics,
	OwnerGuild,
	Paginated,
	PlayerAction,
	Playlist,
	PlaylistList,
	Poll,
	PollInput,
	PollVoters,
	Profile,
	Remind,
	RemindRepeat,
	Recipient,
	RepStanding,
	SearchSource,
	SentMessage,
	Warn,
	WarnSettings,
	ShopItem,
	ShopItemInput,
	Ticket,
	StarboardSettings,
	Suggestion,
	SuggestionSettings,
	SuggestionStatus,
	TempVoiceSettings,
	TicketSettings,
} from "./types";

const get = async <T>(url: string, params?: object) => (await api.get<Response<T>>(url, { params })).data.data;

// Auth
export const loginUrl = (redirect: string) => `/auth/login?redirect=${encodeURIComponent(redirect)}`;
export const logoutUrl = "/auth/logout";

// Users
export const getMe = () => get<Me | null>("/api/users/me");

// Stats
export const getStats = () => get<BotStats>("/api/stats");

// Guilds
export const getGuilds = () => get<GuildListItem[]>("/api/guilds");
export const getGuild = (id: string) => get<GuildInfo | GuildDetails>(`/api/guilds/${encodeURIComponent(id)}`);
export const updateGuildSettings = async (id: string, body: Partial<GuildSettings>) =>
	(await api.patch<Response<GuildSettings>>(`/api/guilds/${encodeURIComponent(id)}/settings`, body)).data.data;

const guildUrl = (id: string, path = "") => `/api/guilds/${encodeURIComponent(id)}${path}`;
const post = async <T>(url: string, body?: object) => (await api.post<Response<T>>(url, body)).data.data;

// Members
export const getMembers = (id: string, params: { q?: string; sort?: MemberSort; page?: number; limit?: number }) =>
	get<Paginated<GuildMember>>(guildUrl(id, "/members"), params);
export const getMember = (id: string, userId: string) =>
	get<GuildMemberDetails>(guildUrl(id, `/members/${encodeURIComponent(userId)}`));
export const updateMemberEconomy = async (id: string, userId: string, body: Partial<Economy>) =>
	(await api.patch<Response<Economy>>(guildUrl(id, `/members/${encodeURIComponent(userId)}/economy`), body)).data
		.data;
export const updateMemberInventory = async (id: string, userId: string, items: InventoryEntry[]) =>
	(
		await api.put<Response<InventoryEntry[]>>(guildUrl(id, `/members/${encodeURIComponent(userId)}/inventory`), {
			items,
		})
	).data.data;
export const resetMember = (id: string, userId: string) =>
	post<Economy>(guildUrl(id, `/members/${encodeURIComponent(userId)}/reset`));
export const resetEconomy = (id: string) => post<{ members: number }>(guildUrl(id, "/economy/reset"));
export const moderateMember = (
	id: string,
	userId: string,
	action: ModerationAction,
	body: { reason?: string; minutes?: number | null; deleteMessageDays?: number },
) => post<{ ok: true }>(guildUrl(id, `/members/${encodeURIComponent(userId)}/${action}`), body);

// Moderation log
export const getModLog = (id: string) => get<GuildModLog>(guildUrl(id, "/modlog"));
export const updateModLog = async (id: string, body: ModLogSettings) =>
	(await api.put<Response<ModLogSettings>>(guildUrl(id, "/modlog"), body)).data.data;

// Honeypot
export const getHoneypot = (id: string) => get<GuildHoneypot>(guildUrl(id, "/honeypot"));
export const updateHoneypot = async (id: string, body: HoneypotSettings) =>
	(await api.put<Response<HoneypotSettings>>(guildUrl(id, "/honeypot"), body)).data.data;

// Game servers
const gameServerUrl = (id: string, serverId: string) => guildUrl(id, `/gameservers/${encodeURIComponent(serverId)}`);
type GameServerTarget = Pick<GameServerInput, "game" | "host" | "port">;
export const getGameServers = (id: string) => get<GuildGameServers>(guildUrl(id, "/gameservers"));
export const testGameServer = (id: string, body: GameServerTarget) =>
	post<GameServerTest>(guildUrl(id, "/gameservers/test"), body);
export const previewGameServer = (
	id: string,
	body: Omit<GameServerInput, "channelId"> & Pick<GameServer, "state" | "lastOnline"> & { serverId: string | null },
) => post<GameServerPreview>(guildUrl(id, "/gameservers/preview"), body);
export const getGameServerHistory = (id: string, serverId: string, range: GameServerRange) =>
	get<GameServerHistory>(guildUrl(id, `/gameservers/${encodeURIComponent(serverId)}/history`), { range });
export const createGameServer = (id: string, body: GameServerInput) =>
	post<GameServer>(guildUrl(id, "/gameservers"), body);
export const updateGameServer = async (id: string, serverId: string, body: GameServerInput) =>
	(await api.put<Response<GameServer>>(gameServerUrl(id, serverId), body)).data.data;
export const deleteGameServer = async (id: string, serverId: string) =>
	(await api.delete<Response<{ ok: true }>>(gameServerUrl(id, serverId))).data.data;

// Warns
export const getWarns = (id: string) => get<GuildWarns>(guildUrl(id, "/warns"));
export const updateWarnSettings = async (id: string, body: WarnSettings) =>
	(await api.put<Response<WarnSettings>>(guildUrl(id, "/warns/settings"), body)).data.data;
export const getMemberWarns = (id: string, userId: string) =>
	get<Warn[]>(guildUrl(id, `/members/${encodeURIComponent(userId)}/warns`));
export const warnMember = (id: string, userId: string, reason: string) =>
	post<{ count: number; punishment: string | null; punished: boolean }>(
		guildUrl(id, `/members/${encodeURIComponent(userId)}/warns`),
		{ reason },
	);
export const removeWarn = async (id: string, warnId: string) =>
	(await api.delete<Response<{ ok: true }>>(guildUrl(id, `/warns/${encodeURIComponent(warnId)}`))).data.data;

// Messages
export const getTempVoice = (id: string) => get<GuildTempVoice>(guildUrl(id, "/temp-voice"));
export const updateTempVoice = async (id: string, body: TempVoiceSettings) =>
	(await api.put<Response<TempVoiceSettings>>(guildUrl(id, "/temp-voice"), body)).data.data;

// Starboard
export const getStarboard = (id: string) => get<GuildStarboard>(guildUrl(id, "/starboard"));
export const updateStarboard = async (id: string, body: StarboardSettings) =>
	(await api.put<Response<StarboardSettings>>(guildUrl(id, "/starboard"), body)).data.data;

// Suggestions
const suggestionUrl = (id: string, suggestionId: string) =>
	guildUrl(id, `/suggestions/${encodeURIComponent(suggestionId)}`);
export const getSuggestionSettings = (id: string) => get<SuggestionSettings>(guildUrl(id, "/suggestions/settings"));
export const updateSuggestionSettings = async (id: string, body: SuggestionSettings) =>
	(await api.put<Response<SuggestionSettings>>(guildUrl(id, "/suggestions/settings"), body)).data.data;
export const getSuggestions = (id: string, params: { page: number; status?: SuggestionStatus }) =>
	get<Paginated<Suggestion>>(guildUrl(id, "/suggestions"), params);
export const answerSuggestion = (
	id: string,
	suggestionId: string,
	body: { status: SuggestionStatus; response: string },
) => post<{ ok: true }>(`${suggestionUrl(id, suggestionId)}/answer`, body);
export const deleteSuggestion = async (id: string, suggestionId: string) =>
	(await api.delete<Response<{ ok: true }>>(suggestionUrl(id, suggestionId))).data.data;

// Tickets
export const getTickets = (id: string) => get<GuildTickets>(guildUrl(id, "/tickets"));
export const updateTicketSettings = async (id: string, body: TicketSettings) =>
	(await api.put<Response<TicketSettings>>(guildUrl(id, "/tickets/settings"), body)).data.data;
export const sendTicketPanel = (id: string, body: { channelId: string; text: string; label: string; emoji?: string }) =>
	post<{ url: string }>(guildUrl(id, "/tickets/panel"), body);

const ticketUrl = (id: string, threadId: string, action: string) =>
	guildUrl(id, `/tickets/${encodeURIComponent(threadId)}/${action}`);
export const getTicketList = (id: string, closed: boolean) => get<Ticket[]>(guildUrl(id, "/tickets/list"), { closed });
export const closeTicket = (id: string, threadId: string, reason: string) =>
	post<{ ok: true }>(ticketUrl(id, threadId, "close"), { reason });
export const reopenTicket = (id: string, threadId: string) => post<{ ok: true }>(ticketUrl(id, threadId, "reopen"));

// Polls
const pollUrl = (id: string, pollId: string, path = "") => guildUrl(id, `/polls/${encodeURIComponent(pollId)}${path}`);
export const getPolls = (id: string) => get<Poll[]>(guildUrl(id, "/polls"));
export const getPollVoters = (id: string, pollId: string) => get<PollVoters>(pollUrl(id, pollId, "/voters"));
export const createPoll = (id: string, body: PollInput) => post<{ url: string }>(guildUrl(id, "/polls"), body);
export const endPoll = (id: string, pollId: string) => post<{ ok: true }>(pollUrl(id, pollId, "/end"));
export const deletePoll = async (id: string, pollId: string) =>
	(await api.delete<Response<{ ok: true }>>(pollUrl(id, pollId))).data.data;

// Emojis
const emojiUrl = (id: string, emojiId: string) => guildUrl(id, `/emojis/${encodeURIComponent(emojiId)}`);
export const getEmojis = (id: string) => get<GuildEmojis>(guildUrl(id, "/emojis"));
export const addEmoji = async (id: string, name: string, file: File) => {
	const form = new FormData();
	form.append("file", file);

	return (await api.post<Response<{ ok: true }>>(guildUrl(id, "/emojis"), form, { params: { name } })).data.data;
};
export const renameEmoji = async (id: string, emojiId: string, name: string) =>
	(await api.patch<Response<{ ok: true }>>(emojiUrl(id, emojiId), { name })).data.data;
export const deleteEmoji = async (id: string, emojiId: string) =>
	(await api.delete<Response<{ ok: true }>>(emojiUrl(id, emojiId))).data.data;

// Messages
type Upload = { key: string; file: File };

const messageForm = (payload: object, uploads: Upload[]) => {
	const form = new FormData();
	form.append("payload", JSON.stringify(payload));
	for (const { key, file } of uploads) form.append(key, file);

	return form;
};
const messageUrl = (id: string, channelId: string, messageId: string) =>
	guildUrl(id, `/messages/${encodeURIComponent(channelId)}/${encodeURIComponent(messageId)}`);
export const sendMessage = async (id: string, body: MessageInput & { channelId: string }, uploads: Upload[]) =>
	(await api.post<Response<{ url: string }>>(guildUrl(id, "/messages"), messageForm(body, uploads))).data.data;
export const getSentMessage = (id: string, channelId: string, messageId: string) =>
	get<SentMessage>(messageUrl(id, channelId, messageId));
export const editMessage = async (
	id: string,
	channelId: string,
	messageId: string,
	body: MessageInput & { keep: string[] },
	uploads: Upload[],
) =>
	(await api.patch<Response<{ url: string }>>(messageUrl(id, channelId, messageId), messageForm(body, uploads))).data
		.data;

type ScheduledInput = MessageInput & MessageSchedule;
const scheduledUrl = (id: string, messageId: string) =>
	guildUrl(id, `/messages/scheduled/${encodeURIComponent(messageId)}`);
export const getScheduledMessages = (id: string) => get<GuildScheduledMessages>(guildUrl(id, "/messages/scheduled"));
export const scheduleMessage = async (id: string, body: ScheduledInput, uploads: Upload[]) =>
	(await api.post<Response<{ id: string }>>(guildUrl(id, "/messages/scheduled"), messageForm(body, uploads))).data
		.data;
export const updateScheduledMessage = async (
	id: string,
	messageId: string,
	body: ScheduledInput & { keep: string[] },
	uploads: Upload[],
) => (await api.put<Response<{ id: string }>>(scheduledUrl(id, messageId), messageForm(body, uploads))).data.data;
export const deleteScheduledMessage = async (id: string, messageId: string) =>
	(await api.delete<Response<{ ok: true }>>(scheduledUrl(id, messageId))).data.data;

// Giveaways
const giveawayUrl = (id: string, giveawayId: string, path = "") =>
	guildUrl(id, `/giveaways/${encodeURIComponent(giveawayId)}${path}`);
export const getGiveaways = (id: string) => get<GuildGiveaways>(guildUrl(id, "/giveaways"));
export const createGiveaway = (id: string, body: GiveawayInput) => post<{ ok: true }>(guildUrl(id, "/giveaways"), body);
export const endGiveaway = (id: string, giveawayId: string) => post<{ ok: true }>(giveawayUrl(id, giveawayId, "/end"));
export const rerollGiveaway = (id: string, giveawayId: string) =>
	post<{ winner: string }>(giveawayUrl(id, giveawayId, "/reroll"));
export const toggleGiveaway = (id: string, giveawayId: string, join: boolean) =>
	post<{ ok: true }>(giveawayUrl(id, giveawayId, join ? "/join" : "/leave"));
export const deleteGiveaway = async (id: string, giveawayId: string) =>
	(await api.delete<Response<{ ok: true }>>(giveawayUrl(id, giveawayId))).data.data;

// Greetings
export const getGreetings = (id: string) => get<GuildGreetings>(guildUrl(id, "/greetings"));
export const updateGreetings = async (id: string, body: GreetingSettings) =>
	(await api.put<Response<GreetingSettings>>(guildUrl(id, "/greetings"), body)).data.data;
export const testGreeting = (id: string, kind: GreetingKind, message: GreetingMessage) =>
	post<{ ok: true }>(guildUrl(id, "/greetings/test"), { kind, message });

// Levels
export const getLevels = (id: string) => get<GuildLevels>(guildUrl(id, "/levels"));
export const updateLevels = async (id: string, body: LevelSettings) =>
	(await api.put<Response<LevelSettings>>(guildUrl(id, "/levels"), body)).data.data;
export const syncLevelRoles = (id: string) => post<{ members: number }>(guildUrl(id, "/levels/sync"));

// Economy settings
export const getEconomySettings = (id: string) => get<GuildEconomySettings>(guildUrl(id, "/economy/settings"));
export const updateEconomySettings = async (id: string, body: EconomySettings) =>
	(await api.put<Response<EconomySettings>>(guildUrl(id, "/economy/settings"), body)).data.data;

export const getActivityStats = (id: string, days: number) => get<ActivityStats>(guildUrl(id, "/activity"), { days });
export const getEconomyStats = (id: string, days: number) =>
	get<EconomyStats>(guildUrl(id, "/economy/stats"), { days });

// Shop
export const getShop = (id: string) => get<GuildShop>(guildUrl(id, "/shop"));
export const createShopItem = (id: string, body: ShopItemInput) => post<ShopItem>(guildUrl(id, "/shop"), body);
export const addStarterItems = (id: string) => post<{ added: number }>(guildUrl(id, "/shop/starter"));
export const updateShopItem = async (id: string, itemId: string, body: ShopItemInput) =>
	(await api.put<Response<ShopItem>>(guildUrl(id, `/shop/${encodeURIComponent(itemId)}`), body)).data.data;
export const deleteShopItem = async (id: string, itemId: string) =>
	(await api.delete<Response<{ ok: true }>>(guildUrl(id, `/shop/${encodeURIComponent(itemId)}`))).data.data;

// Audit log
export const getOverview = (id: string) => get<GuildOverview>(guildUrl(id, "/overview"));

export const getAudit = (id: string, params: { page?: number; limit?: number; types?: string; actor?: string }) =>
	get<GuildAudit>(guildUrl(id, "/audit"), params);

// Music, the state itself comes over the websocket
export const musicSocketUrl = (id: string) =>
	`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${guildUrl(id, "/music/ws")}`;
export const getMusicLyrics = (id: string) => get<MusicLyrics>(guildUrl(id, "/music/lyrics"));
export const musicAction = (id: string, action: PlayerAction) =>
	post<{ ok: true }>(guildUrl(id, "/music/action"), { action });
export const musicFilter = (id: string, name: MusicFilter | "reset") =>
	post<{ ok: true }>(guildUrl(id, "/music/filter"), { name });
export const musicVolume = (id: string, value: number) => post<{ ok: true }>(guildUrl(id, "/music/volume"), { value });
export const musicSeek = (id: string, position: number) =>
	post<{ ok: true }>(guildUrl(id, "/music/seek"), { position });
export const musicRemove = (id: string, index: number) => post<{ ok: true }>(guildUrl(id, "/music/remove"), { index });
export const musicMove = (id: string, from: number, to: number) =>
	post<{ ok: true }>(guildUrl(id, "/music/move"), { from, to });
export const musicClear = (id: string) => post<{ ok: true }>(guildUrl(id, "/music/clear"));
export const musicPlay = (id: string, body: { query: string; source?: SearchSource; next?: boolean }) =>
	post<{ added: number; title: string | null }>(guildUrl(id, "/music/play"), body);

export const musicPlayPlaylist = (id: string, body: { playlistId: string; shuffle?: boolean }) =>
	post<{ added: number; unavailable: number; title: string }>(guildUrl(id, "/music/playlist"), body);

export const musicSaveQueue = (id: string, body: { playlistId?: string; name?: string }) =>
	post<{ added: number; skipped: number; playlistId: string; title: string }>(guildUrl(id, "/music/save"), body);

// Playlists
const playlistUrl = (id: string, path = "") => `/api/users/me/playlists/${encodeURIComponent(id)}${path}`;

export const getPlaylists = () => get<PlaylistList>("/api/users/me/playlists");
export const getPlaylist = (id: string) => get<Playlist>(playlistUrl(id));
export const createPlaylist = (name: string) => post<Playlist>("/api/users/me/playlists", { name });
export const renamePlaylist = async (id: string, name: string) =>
	(await api.patch<Response<Playlist>>(playlistUrl(id), { name })).data.data;
export const deletePlaylist = async (id: string) =>
	(await api.delete<Response<{ ok: true }>>(playlistUrl(id))).data.data;
export const addPlaylistTracks = (id: string, body: { query: string; source?: SearchSource }) =>
	post<{ added: number; skipped: number; title: string | null; playlist: Playlist }>(
		playlistUrl(id, "/tracks"),
		body,
	);
export const removePlaylistTrack = async (id: string, index: number) =>
	(await api.delete<Response<Playlist>>(playlistUrl(id, `/tracks/${index}`))).data.data;
export const uploadPlaylistFile = async (
	id: string,
	file: File,
	index?: number,
	onProgress?: (percent: number) => void,
) => {
	const form = new FormData();
	form.append("file", file);

	const url = playlistUrl(id, index === undefined ? "/upload" : `/tracks/${index}/upload`);
	const { data } = await api.post<Response<{ title: string; playlist: Playlist }>>(url, form, {
		onUploadProgress: event => event.total && onProgress?.(Math.round((event.loaded / event.total) * 100)),
	});

	return data.data;
};
export const renamePlaylistTrack = async (id: string, index: number, body: { title: string; author: string }) =>
	(await api.patch<Response<Playlist>>(playlistUrl(id, `/tracks/${index}`), body)).data.data;
export const movePlaylistTrack = (id: string, from: number, to: number) =>
	post<Playlist>(playlistUrl(id, "/move"), { from, to });

// Profile
export const getProfile = () => get<Profile>("/api/users/me/profile");
export const findSecret = (secret: string) => post<{ isNew: boolean }>(`/api/users/me/secrets/${secret}`);
export const updateProfile = async (body: {
	bio?: string | null;
	birthdate?: { day: number; month: number; year: number } | null;
	hideAge?: boolean;
}) =>
	(await api.patch<Response<Pick<Profile, "bio" | "birthdate" | "hideAge">>>("/api/users/me/profile", body)).data
		.data;
export const createRemind = (body: {
	message: string;
	sendAt: number;
	repeat: RemindRepeat | null;
	timeZone: string;
	language: string;
}) => post<Remind>("/api/users/me/reminds", body);
export const deleteRemind = async (remind: Remind) =>
	(
		await api.delete<Response<{ ok: true }>>("/api/users/me/reminds", {
			params: { createdAt: remind.createdAt, sendAt: remind.sendAt },
		})
	).data.data;

// Public
export const getCommands = (lang: string) => get<BotCommand[]>("/api/commands", { lang });
export const giveRep = (userId: string) =>
	post<{ given: boolean; until: number }>(`/api/users/${encodeURIComponent(userId)}/rep`);
export const getRepLeaderboard = () => get<RepStanding[]>("/api/leaderboard/rep");
export const getGuildProfile = (id: string) => get<GuildProfile>(guildUrl(id, "/me"));

export const catchGingerbread = (id: string) => post<{ reward: number }>(guildUrl(id, "/economy/gingerbread"));
export const getGuildEconomy = (id: string) => get<GuildEconomy>(guildUrl(id, "/economy"));
const jobUrl = (id: string, jobId: string) => guildUrl(id, `/economy/jobs/${encodeURIComponent(jobId)}`);
export const learnJob = (id: string, jobId: string) => post<GuildEconomy>(`${jobUrl(id, jobId)}/learn`);
export const selectJob = (id: string, jobId: string) => post<GuildEconomy>(`${jobUrl(id, jobId)}/select`);
const petUrl = (id: string, petId: string) => guildUrl(id, `/economy/pets/${encodeURIComponent(petId)}`);
export const buyPet = (id: string, petId: string) => post<GuildEconomy>(`${petUrl(id, petId)}/buy`);
export const selectPet = (id: string, petId: string) => post<GuildEconomy>(`${petUrl(id, petId)}/select`);
export const feedPet = (id: string, petId: string) => post<GuildEconomy>(`${petUrl(id, petId)}/feed`);
export const renamePet = async (id: string, petId: string, name: string) =>
	(await api.put<Response<GuildEconomy>>(`${petUrl(id, petId)}/name`, { name })).data.data;
export const moveCredits = (id: string, action: BankAction, body: { amount: number; userId?: string }) =>
	post<GuildEconomy>(guildUrl(id, `/economy/bank/${action}`), body);
export const buyItem = (id: string, itemId: string) =>
	post<GuildEconomy>(guildUrl(id, `/economy/shop/${encodeURIComponent(itemId)}/buy`));
const inventoryUrl = (id: string, itemId: string) => guildUrl(id, `/economy/inventory/${encodeURIComponent(itemId)}`);
export const useItem = (id: string, itemId: string) => post<GuildEconomy>(`${inventoryUrl(id, itemId)}/use`);
export const sellItem = (id: string, itemId: string) => post<GuildEconomy>(`${inventoryUrl(id, itemId)}/sell`);
export const giftItem = (id: string, itemId: string, userId: string) =>
	post<GuildEconomy>(`${inventoryUrl(id, itemId)}/gift`, { userId });
export const buyCustomRole = (id: string, body: { name: string; color: string }) =>
	post<GuildEconomy>(guildUrl(id, "/economy/role"), body);
export const editCustomRole = async (id: string, body: { name: string; color: string }) =>
	(await api.put<Response<GuildEconomy>>(guildUrl(id, "/economy/role"), body)).data.data;
export const extendCustomRole = (id: string) => post<GuildEconomy>(guildUrl(id, "/economy/role/extend"));
export const buyTickets = (id: string, body: { count: number; price: number }) =>
	post<GuildEconomy>(guildUrl(id, "/economy/lottery/tickets"), body);
export const endLottery = (id: string, action: "draw" | "cancel") =>
	post<GuildEconomy>(guildUrl(id, `/economy/lottery/${action}`));
export const moveLottery = async (id: string, channelId: string) =>
	(await api.put<Response<GuildEconomy>>(guildUrl(id, "/economy/lottery/channel"), { channelId })).data.data;
export const createLot = (id: string, body: { goods: string; quantity: number; auction: boolean; price: number }) =>
	post<GuildEconomy>(guildUrl(id, "/economy/market"), body);
const lotUrl = (id: string, lotId: string) => guildUrl(id, `/economy/market/${encodeURIComponent(lotId)}`);
export const buyLot = (id: string, lotId: string) => post<GuildEconomy>(`${lotUrl(id, lotId)}/buy`);
export const bidOnLot = (id: string, lotId: string, amount: number) =>
	post<GuildEconomy>(`${lotUrl(id, lotId)}/bid`, { amount });
export const cancelLot = (id: string, lotId: string) => post<GuildEconomy>(`${lotUrl(id, lotId)}/cancel`);
export const contributeToGoal = (id: string, amount: number) =>
	post<GuildEconomy>(guildUrl(id, "/economy/goal/contribute"), { amount });
export const getGoalRoles = (id: string) => get<GuildRole[]>(guildUrl(id, "/economy/goal/roles"));
export const createGoal = (id: string, body: GoalInput) => post<GuildEconomy>(guildUrl(id, "/economy/goal"), body);
export const cancelGoal = (id: string) => post<GuildEconomy>(guildUrl(id, "/economy/goal/cancel"));
export const moveGoal = async (id: string, channelId: string) =>
	(await api.put<Response<GuildEconomy>>(guildUrl(id, "/economy/goal/channel"), { channelId })).data.data;
export const cardSampleUrl = (kind: "background" | "frame", id: string) => `/api/profile-card/${kind}/${id}`;
/** Without a style it's what the member has on now */
export const cardUrl = (id: string, style?: CardStyle) => {
	const url = guildUrl(id, "/economy/card");
	if (!style) return url;

	return `${url}?${new URLSearchParams({
		background: style.background ?? "",
		frame: style.frame,
		color: style.color ?? "",
		title: style.title ?? "",
	})}`;
};
export const applyCardStyle = async (id: string, style: CardStyle) =>
	(await api.put<Response<GuildEconomy>>(guildUrl(id, "/economy/card"), style)).data.data;
export const getRecipients = (id: string, q: string) => get<Recipient[]>(guildUrl(id, "/economy/recipients"), { q });

export const getGuildLeaderboard = (id: string, type: GuildLeaderboardType) =>
	get<{ type: GuildLeaderboardType; items: GuildStanding[] }>(guildUrl(id, "/leaderboard"), { type });

// Owner
const del = async <T>(url: string) => (await api.delete<Response<T>>(url)).data.data;

const ownerSocketUrl = (path: string) =>
	`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/owner${path}`;

export const ownerLogsSocketUrl = () => ownerSocketUrl("/logs/ws");
export const lavalinkLogsSocketUrl = () => ownerSocketUrl("/lavalink/logs/ws");
export const getBotSettings = () => get<BotSettings>("/api/owner/settings");
export const updateBotSettings = async (body: Partial<BotSettings>) =>
	(await api.patch<Response<BotSettings>>("/api/owner/settings", body)).data.data;
export const getOwnerGuilds = () => get<OwnerGuild[]>("/api/owner/guilds");
export const leaveGuild = (id: string) => post<{ ok: true }>(`/api/owner/guilds/${encodeURIComponent(id)}/leave`);
export const getLavalink = () => get<LavalinkInfo>("/api/owner/lavalink");
export const getLavalinkMetrics = () => get<LavalinkNodeMetrics[]>("/api/owner/lavalink/metrics");
export const destroyPlayer = (guildId: string) =>
	post<{ ok: true }>(`/api/owner/lavalink/players/${encodeURIComponent(guildId)}/destroy`);
export const getTasks = () => get<{ tasks: CronTaskInfo[]; migrations: MigrationInfo[] }>("/api/owner/tasks");
export const runTask = (name: string) => post<{ started: true }>(`/api/owner/tasks/${encodeURIComponent(name)}/run`);
export const getBlacklist = () => get<BlacklistEntry[]>("/api/owner/blacklist");
export const addBlacklist = (body: { type: BlacklistEntry["type"]; id: string; reason?: string }) =>
	post<{ ok: true }>("/api/owner/blacklist", body);
export const removeBlacklist = (entry: Pick<BlacklistEntry, "type" | "id">) =>
	del<{ ok: true }>(`/api/owner/blacklist/${entry.type}/${encodeURIComponent(entry.id)}`);
export const getCommandStats = (days: number) => get<CommandStats>("/api/owner/stats/commands", { days });
