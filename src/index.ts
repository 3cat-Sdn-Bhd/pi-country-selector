import { realpath } from "node:fs/promises";
import { resolve } from "node:path";
import {
	createReadToolDefinition,
	detectSupportedImageMimeTypeFromFile,
	type ExtensionAPI,
	type ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { COUNTRIES, CountryMarkdownError, isCountry } from "./country.ts";
import { filterPromptKnowledge } from "./prompt.ts";
import { countryReadOperations } from "./read.ts";
import { COUNTRY_ENTRY, countryBranch, countryEntryData } from "./session.ts";

const NEW_SESSION_NOTICE =
	"This conversation predates country isolation or contains mixed country history. Use /country to start a clean session.";

function reportError(ctx: ExtensionContext, message: string): void {
	if (ctx.hasUI) ctx.ui.notify(message, "error");
	else console.error(message);
}

export default function gatoKnowledgeReader(pi: ExtensionAPI) {
	let knowledgePaths = new Set<string>();
	const branch = (ctx: ExtensionContext) => countryBranch(ctx.sessionManager.getBranch());
	const showCountry = (ctx: ExtensionContext) => {
		if (ctx.hasUI) ctx.ui.setStatus(COUNTRY_ENTRY, `country: ${branch(ctx).country}`);
	};

	pi.on("session_start", (_event, ctx) => {
		showCountry(ctx);
		// Keep an externally provided read tool and the host's tool selection intact.
		if (!pi.getAllTools().some((tool) => tool.name === "read" && tool.sourceInfo.path === "builtin:read")) return;
		pi.registerTool({
			...createReadToolDefinition(ctx.cwd),
			defaultActive: pi.getActiveTools().includes("read"),
			async execute(id, params, signal, onUpdate, toolCtx) {
				const state = branch(toolCtx);
				if (state.blocked) throw new Error(NEW_SESSION_NOTICE);
				const { operations, isFilteredText } = countryReadOperations(
					toolCtx.cwd,
					state.country,
					knowledgePaths,
					detectSupportedImageMimeTypeFromFile,
					signal,
				);
				const read = createReadToolDefinition(toolCtx.cwd, {
					operations,
					autoResizeImages: pi.getSettings().images?.autoResize,
				});
				try {
					const result = await read.execute(id, params, signal, onUpdate, toolCtx);
					if (isFilteredText() && result.details?.truncation?.firstLineExceedsLimit) {
						// Pi's default oversized-line message suggests reading the raw file with a shell.
						throw new CountryMarkdownError("A line in the filtered knowledge exceeds the read tool's output limit");
					}
					return result;
				} catch (error) {
					if (error instanceof CountryMarkdownError) reportError(toolCtx, `Knowledge file withheld: ${error.message}`);
					throw error;
				}
			},
		});
	});
	pi.on("session_tree", (_event, ctx) => showCountry(ctx));

	pi.registerCommand("country", {
		description: `Select the knowledge-base country (${COUNTRIES.join(", ")})`,
		getArgumentCompletions: (prefix) => {
			const items = COUNTRIES.filter((c) => c.startsWith(prefix.toUpperCase())).map((c) => ({ value: c, label: c }));
			return items.length ? items : null;
		},
		handler: async (args, ctx) => {
			const typed = args.trim().toUpperCase();
			const choice = isCountry(typed)
				? typed
				: ctx.hasUI
					? await ctx.ui.select("Knowledge country", [...COUNTRIES])
					: undefined;
			if (!isCountry(choice)) return;
			await ctx.waitForIdle();
			const state = branch(ctx);
			if (state.blocked || (state.hasHistory && choice !== state.country)) {
				await ctx.newSession({
					setup: async (session) => {
						session.appendCustomEntry(COUNTRY_ENTRY, countryEntryData(choice));
					},
				});
				return;
			}
			if (!state.isolated || choice !== state.country) pi.appendEntry(COUNTRY_ENTRY, countryEntryData(choice));
			showCountry(ctx);
			if (ctx.hasUI) ctx.ui.notify(`Knowledge country: ${choice}`, "info");
		},
	});

	pi.on("input", (_event, ctx) => {
		if (!branch(ctx).blocked) return;
		reportError(ctx, NEW_SESSION_NOTICE);
		return { action: "handled" };
	});
	pi.on("session_before_compact", (event) => {
		if (countryBranch(event.branchEntries).blocked) return { cancel: true };
	});
	pi.on("session_before_tree", ({ preparation }, ctx) => {
		if (!preparation.userWantsSummary) return;
		const current = branch(ctx);
		const destination = countryBranch(ctx.sessionManager.getBranch(preparation.targetId));
		if (current.blocked || destination.blocked || current.country !== destination.country) {
			reportError(ctx, "Country history cannot be carried into this branch. Navigate without a summary.");
			return { cancel: true };
		}
	});
	pi.on("context_with_system", (_event, ctx) => {
		// Custom messages can start a request without running the input handler.
		if (!branch(ctx).blocked) return;
		ctx.abort();
		return { messages: [] };
	});

	pi.on("before_agent_start", async ({ systemPromptOptions }, ctx) => {
		const state = branch(ctx);
		if (state.blocked) {
			reportError(ctx, NEW_SESSION_NOTICE);
			ctx.abort();
			return;
		}
		if (!state.isolated) pi.appendEntry(COUNTRY_ENTRY, countryEntryData(state.country));

		const paths = [
			...systemPromptOptions.contextFiles.map((file) => file.path),
			...systemPromptOptions.skills.map((skill) => skill.filePath),
		].map((path) => resolve(ctx.cwd, path));
		filterPromptKnowledge(systemPromptOptions, state.country, (path, error) => {
			reportError(ctx, `Knowledge withheld from the prompt (${JSON.stringify(path)}): ${error.message}`);
		});
		const canonicalPaths = await Promise.allSettled(paths.map((path) => realpath(path)));
		knowledgePaths = new Set(paths);
		for (const result of canonicalPaths) {
			if (result.status === "fulfilled") knowledgePaths.add(result.value);
		}
	});
}
