import { PROJECT_ROOT } from "@/constants/index.js";
import logger from "@/helpers/logger.js";
import { ExtendedClient } from "@/structures/client.js";
import fs from "fs/promises";
import i18next, { TOptionsBase } from "i18next";
import Backend from "i18next-fs-backend";
import { join, resolve } from "path";
import supportedLanguages from "./language-meta.js";

interface InternationalizationServiceOptions {
	defaultLanguage?: string;
}

interface WalkDirectoryResult {
	namespaces: string[];
	languages: string[];
}

export default class InternationalizationService {
	private client: ExtendedClient;
	private options: {
		localesPath: string;
		defaultLanguage: string;
	};
	private namespaces = new Set<string>();
	public readonly ready: Promise<unknown>;

	constructor(client: ExtendedClient, options: InternationalizationServiceOptions = {}) {
		this.client = client;
		this.options = {
			localesPath: join(PROJECT_ROOT, "services", "languages", "locales"),
			defaultLanguage: options.defaultLanguage || this.client.configService.get("DEFAULT_LANG"),
		};
		this.ready = this.init();
	}

	get SupportedLanguages(): string[] {
		return supportedLanguages.map(lang => lang.locale);
	}

	/** Finds a supported language by a code from Discord or the dashboard, like "ru" or "en-GB" */
	findLanguage(code: unknown) {
		if (typeof code !== "string") return;

		const [short] = code.split("-");
		return this.SupportedLanguages.find(lng => lng.split("-")[0] === short);
	}

	/** Adds the namespace to a short key. "REPEATS:daily" is short too, only "common:YES" starts with a namespace */
	resolveKey(key: string, namespace: string) {
		return this.namespaces.has(key.split(":")[0]) ? key : `${namespace}:${key}`;
	}

	private async walkDirectory(
		dir: string,
		namespaces: string[] = [],
		folderName: string = "",
	): Promise<WalkDirectoryResult> {
		const files = await fs.readdir(dir, { withFileTypes: true });

		const languages: string[] = [];
		for (const file of files)
			if (file.isDirectory()) {
				const isLanguage = file.name.includes("-");
				if (isLanguage) languages.push(file.name);

				const folder = await this.walkDirectory(
					join(dir, file.name),
					namespaces,
					isLanguage ? "" : `${file.name}/`,
				);

				namespaces = folder.namespaces;
			} else namespaces.push(`${folderName}${file.name.substr(0, file.name.length - 5)}`);

		return { namespaces: [...new Set(namespaces)], languages };
	}

	public translate(key: string, options?: TOptionsBase | Record<string, string>) {
		const lng = options?.lng || this.options.defaultLanguage;
		return i18next.t(key, { ...options, lng });
	}

	private async init() {
		const { namespaces, languages } = await this.walkDirectory(this.options.localesPath);
		this.namespaces = new Set(namespaces);

		const i18nInstance = await i18next.use(Backend).init({
			backend: {
				loadPath: resolve(this.options.localesPath, "./{{lng}}/{{ns}}.json"),
			},
			debug: false,
			fallbackLng: this.options.defaultLanguage,
			interpolation: { escapeValue: false },
			load: "currentOnly",
			preload: languages,
			ns: namespaces,
			defaultNS: namespaces[0],
			initAsync: false,
			// Commands without arguments have an empty USAGE
			returnEmptyString: true,
			saveMissing: true,
			missingKeyHandler: (_languages, namespace, key) =>
				logger.warn(`[Locales] Missing key "${namespace}:${key}"`),
		});

		logger.info("Internationalization initialized");

		return i18nInstance;
	}
}
