import { constants } from "node:fs";
import { access, open, readFile, realpath, stat } from "node:fs/promises";
import { type Country, CountryMarkdownError, filterCountryMarkdown } from "./country.ts";
import { isKnowledgePath } from "./prompt.ts";

const MAX_KNOWLEDGE_BYTES = 8 * 1024 * 1024;

async function readKnowledge(path: string, country: Country, signal?: AbortSignal): Promise<Buffer> {
	const handle = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
	try {
		const stats = await handle.stat();
		if (!stats.isFile()) throw new CountryMarkdownError("Knowledge must be a regular text file");
		const tooLarge = () => new CountryMarkdownError("Knowledge exceeds the 8 MiB filtering limit");
		if (stats.size > MAX_KNOWLEDGE_BYTES) throw tooLarge();
		const chunks: Buffer[] = [];
		let bytes = 0;
		for await (const chunk of handle.createReadStream({ end: MAX_KNOWLEDGE_BYTES, autoClose: false })) {
			signal?.throwIfAborted();
			bytes += chunk.length;
			if (bytes > MAX_KNOWLEDGE_BYTES) throw tooLarge();
			chunks.push(chunk);
		}
		return Buffer.from(filterCountryMarkdown(Buffer.concat(chunks, bytes).toString("utf8"), country));
	} finally {
		await handle.close();
	}
}

export function countryReadOperations(
	cwd: string,
	country: Country,
	knowledgePaths: ReadonlySet<string>,
	detectImageMimeType: (path: string) => Promise<string | undefined | null>,
	signal?: AbortSignal,
) {
	let target: Promise<{ path: string; isKnowledge: boolean }> | undefined;
	let filteredText = false;
	const resolveTarget = (path: string) =>
		(target ??= Promise.all([realpath(path), realpath(cwd)]).then(([canonicalPath, canonicalCwd]) => ({
			path: canonicalPath,
			isKnowledge:
				knowledgePaths.has(path) ||
				knowledgePaths.has(canonicalPath) ||
				isKnowledgePath(path, cwd) ||
				isKnowledgePath(canonicalPath, canonicalCwd),
		})));

	return {
		isFilteredText: () => filteredText,
		operations: {
			async access(path: string) {
				const file = await resolveTarget(path);
				if (file.isKnowledge && !(await stat(file.path)).isFile()) {
					throw new CountryMarkdownError("Knowledge must be a regular text file");
				}
				await access(file.path, constants.R_OK);
			},
			async detectImageMimeType(path: string) {
				const file = await resolveTarget(path);
				const mimeType = await detectImageMimeType(file.path);
				filteredText = file.isKnowledge && !mimeType;
				return mimeType;
			},
			async readFile(path: string) {
				const file = await resolveTarget(path);
				return filteredText ? readKnowledge(file.path, country, signal) : readFile(file.path, { signal });
			},
			async *createReadStream(path: string) {
				const file = await resolveTarget(path);
				if (filteredText) {
					yield await readKnowledge(file.path, country, signal);
					return;
				}
				const handle = await open(file.path, "r");
				try {
					const stats = await handle.stat();
					const end = stats.isFile() && stats.size > 0 ? stats.size - 1 : undefined;
					yield* handle.createReadStream({ end, autoClose: false });
				} finally {
					await handle.close();
				}
			},
		},
	};
}
