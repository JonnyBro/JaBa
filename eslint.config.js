import globals from "globals";
import pluginJs from "@eslint/js";
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";

/** @type {import("eslint").Linter.Config[]} */
export default [
	pluginJs.configs.recommended,
	{
		files: ["**/*.ts"],
		ignores: ["**/*.d.ts", "dist", "node_modules", "dashboard/**"],
		languageOptions: {
			globals: globals.node,
			ecmaVersion: "latest",
			sourceType: "module",
			parser: tsParser,
			parserOptions: { projectService: true },
		},
		plugins: {
			"@typescript-eslint": tsPlugin,
		},
		rules: {
			"max-len": ["error", { code: 120, ignoreRegExpLiterals: true }],
			"no-unused-vars": "off",
			"@typescript-eslint/no-unused-vars": [
				"error",
				{
					argsIgnorePattern: "^_",
					varsIgnorePattern: "^_",
					caughtErrorsIgnorePattern: "^_",
				},
			],
			"@typescript-eslint/no-floating-promises": "error",
			"arrow-body-style": ["error", "as-needed"],
			camelcase: ["error", { properties: "never" }],
			curly: ["error", "multi"],
			eqeqeq: ["error", "always"],
			"no-var": "error",
			"prefer-const": "error",
			yoda: "error",
		},
	},
];
