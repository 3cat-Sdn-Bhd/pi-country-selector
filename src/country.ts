export const COUNTRIES = ["MY", "PH"] as const;
export type Country = (typeof COUNTRIES)[number];
export const DEFAULT_COUNTRY: Country = "MY";

export function isCountry(value: unknown): value is Country {
	return COUNTRIES.some((country) => country === value);
}

type Directive = { start: number; contentStart: number; contentEnd: number; end: number; country: Country };

const LINE_START = String.raw`(?:(?<=\n)|(?<=\r)|^)`;
const LINE_END = String.raw`(?:\r\n|\r|\n|$)`;
const BLOCK_MARKER = new RegExp(
	String.raw`${LINE_START}:::(?:(my|ph)(?=[ \t\r\n]|$)([^\r\n]*)|[ \t]*)${LINE_END}`,
	"g",
);
const INLINE_TOKEN = /(?:my|ph)\[|[[\]\r\n]/g;
const WORD = /[A-Za-z0-9_]/;

const unclosedDirective = () => new CountryMarkdownError("Knowledge has an unclosed country directive");
const overlappingDirectives = () => new CountryMarkdownError("Knowledge has nested or overlapping country directives");

// `my[...]` and `ph[...]` on one line; brackets nest, a preceding word char cancels the marker.
function inlineDirectives(markdown: string): Directive[] {
	const directives: Directive[] = [];
	let opening: Pick<Directive, "start" | "contentStart" | "country"> | undefined;
	let depth = 0;
	for (const { 0: token, index } of markdown.matchAll(INLINE_TOKEN)) {
		if (token.length > 1 && (index === 0 || !WORD.test(markdown[index - 1]))) {
			if (opening) throw overlappingDirectives();
			opening = { start: index, contentStart: index + token.length, country: token.startsWith("my") ? "MY" : "PH" };
			depth = 1;
			continue;
		}
		if (!opening) continue;
		if (token === "\r" || token === "\n") throw unclosedDirective();
		if (token.endsWith("[")) depth++;
		else if (--depth === 0) {
			directives.push({ ...opening, contentEnd: index, end: index + 1 });
			opening = undefined;
		}
	}
	if (opening) throw unclosedDirective();
	return directives;
}

// `:::my` ... `:::` on their own lines.
function blockDirectives(markdown: string): Directive[] {
	const directives: Directive[] = [];
	let opening: Pick<Directive, "start" | "contentStart" | "country"> | undefined;
	for (const { 0: marker, 1: country, 2: trailingText, index } of markdown.matchAll(BLOCK_MARKER)) {
		const end = index + marker.length;
		if (country) {
			if (opening) throw overlappingDirectives();
			if (trailingText.trim()) throw new CountryMarkdownError("Knowledge has a malformed country block opener");
			opening = { start: index, contentStart: end, country: country === "my" ? "MY" : "PH" };
		} else if (opening) {
			directives.push({ ...opening, contentEnd: index, end });
			opening = undefined;
		}
	}
	if (opening) throw unclosedDirective();
	return directives;
}

export class CountryMarkdownError extends Error {}

export function filterCountryMarkdown(markdown: string, country: Country): string {
	const directives = [...inlineDirectives(markdown), ...blockDirectives(markdown)].sort((a, b) => a.start - b.start);
	for (let i = 1; i < directives.length; i++) {
		if (directives[i].start < directives[i - 1].end) {
			throw overlappingDirectives();
		}
	}
	const parts: string[] = [];
	let cursor = 0;
	for (const d of directives) {
		parts.push(markdown.slice(cursor, d.start));
		if (d.country === country) parts.push(markdown.slice(d.contentStart, d.contentEnd));
		cursor = d.end;
	}
	parts.push(markdown.slice(cursor));
	return parts.join("");
}
