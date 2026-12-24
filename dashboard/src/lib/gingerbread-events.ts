import { createEventHook } from "@vueuse/core";

export type Reaction = "joy" | "sad";

const reactions = createEventHook<Reaction>();

/** The gingerbread man shows how he feels about what happened on the page. Does nothing when he isn't there */
export const react = (reaction: Reaction) => void reactions.trigger(reaction);
export const onReaction = reactions.on;

/** Hidden achievements, the same ids are in the bot */
export type Secret =
	| "snowball"
	| "snowman"
	| "demolition"
	| "rolled"
	| "fling"
	| "hat"
	| "bitten"
	| "ride"
	| "woke"
	| "friend"
	| "dodge"
	| "newYear";

const secrets = createEventHook<Secret>();

export const unlock = (secret: Secret) => void secrets.trigger(secret);
export const onUnlock = secrets.on;
