import { constants } from "node:fs";
import { access, open, readFile, realpath, stat } from "node:fs/promises";
import { buffer } from "node:stream/consumers";
import { type Country, CountryMarkdownError, filterCountryMarkdown } from "./country.ts";
import { isKnowledgePath } from "./prompt.ts";

const MAX_KNOWLEDGE_BYTES = 8 * 1024 * 1024;
const knowledgeTooLarge = () => new CountryMarkdownError("Knowledge exceeds the 8 MiB filtering limit");

async function* streamFile(path: string, limit?: number, signal?: AbortSignal) {
	const handle = await open(path, limit === undefined ? "r" : constants.O_RDONLY | constants.O_NONBLOCK);
	try {
		const stats = await handle.stat();
		if (limit !== undefined) {
			if (!stats.isFile()) throw new CountryMarkdownError("Knowledge must be a regular text file");
			if (stats.size > limit) throw knowledgeTooLarge();
		}
		// With a limit, the inclusive end reads one extra byte to detect growth past the cap.
		const end = limit ?? (stats.isFile() && stats.size > 0 ? stats.size - 1 : undefined);
		signal?.throwIfAborted();
		yield* handle.createReadStream({ end, autoClose: false, signal });
	} finally {
		await handle.close();
	}
}

async function readKnowledge(path: string, country: Country, signal?: AbortSignal): Promise<Buffer> {
	const content = await buffer(streamFile(path, MAX_KNOWLEDGE_BYTES, signal));
	if (content.length > MAX_KNOWLEDGE_BYTES) throw knowledgeTooLarge();
	return Buffer.from(filterCountryMarkdown(content.toString("utf8"), country));
}

export function countryReadOperations(
	cwd: string,
	country: Country,
	knowledgePaths: ReadonlySet<string>,
	detectImageMimeType: (path: string) => Promise<string | undefined | null>,
	signal?: AbortSignal,
) {
	const inspectTarget = async (path: string) => {
		const [canonicalPath, canonicalCwd] = await Promise.all([realpath(path), realpath(cwd)]);
		const isKnowledge =
			knowledgePaths.has(path) ||
			knowledgePaths.has(canonicalPath) ||
			isKnowledgePath(path, cwd) ||
			isKnowledgePath(canonicalPath, canonicalCwd);
		if (isKnowledge && !(await stat(canonicalPath)).isFile()) {
			throw new CountryMarkdownError("Knowledge must be a regular text file");
		}
		await access(canonicalPath, constants.R_OK);
		const mimeType = await detectImageMimeType(canonicalPath);
		return { path: canonicalPath, mimeType, filterText: isKnowledge && !mimeType };
	};
	let target: ReturnType<typeof inspectTarget> | undefined;
	const resolveTarget = (path: string) => (target ??= inspectTarget(path));

	return {
		isFilteredText: async () => (await target)?.filterText === true,
		operations: {
			async access(path: string) {
				await resolveTarget(path);
			},
			async detectImageMimeType(path: string) {
				return (await resolveTarget(path)).mimeType;
			},
			async readFile(path: string) {
				const file = await resolveTarget(path);
				return file.filterText ? readKnowledge(file.path, country, signal) : readFile(file.path, { signal });
			},
			async *createReadStream(path: string) {
				const file = await resolveTarget(path);
				if (file.filterText) yield await readKnowledge(file.path, country, signal);
				else yield* streamFile(file.path);
			},
		},
	};
}
