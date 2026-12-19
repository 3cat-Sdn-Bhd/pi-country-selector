import { relative, resolve, sep } from "node:path";
import { type Country, CountryMarkdownError, filterCountryMarkdown } from "./country.ts";

export function filterPromptKnowledge<
	ContextFile extends { path: string; content: string },
	Skill extends { filePath: string; description: string },
>(
	options: { contextFiles: ContextFile[]; skills: Skill[] },
	country: Country,
	reportError: (path: string, error: CountryMarkdownError) => void,
): void {
	const filter = (value: string, path: string): string | undefined => {
		try {
			return filterCountryMarkdown(value, country);
		} catch (error) {
			reportError(
				path,
				error instanceof CountryMarkdownError ? error : new CountryMarkdownError("Knowledge could not be filtered"),
			);
		}
	};
	options.contextFiles = options.contextFiles.flatMap((file) => {
		const content = filter(file.content, file.path);
		return content === undefined ? [] : [{ ...file, content }];
	});
	options.skills = options.skills.flatMap((skill) => {
		const description = filter(skill.description, skill.filePath);
		return description?.trim() ? [{ ...skill, description }] : [];
	});
}

export function isKnowledgePath(path: string, cwd: string): boolean {
	const rel = relative(cwd, resolve(cwd, path));
	return rel === "AGENTS.md" || rel.startsWith(`.agents${sep}skills${sep}`);
}
