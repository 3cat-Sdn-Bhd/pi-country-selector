import { type Country, DEFAULT_COUNTRY, isCountry } from "./country.ts";

export const COUNTRY_ENTRY = "gato-country";

interface SessionEntry {
	type: string;
	customType?: string;
	data?: unknown;
}

export function countryEntryData(country: Country) {
	return { country, isolated: true };
}

export function countryBranch(entries: readonly SessionEntry[]) {
	let country = DEFAULT_COUNTRY;
	let hasHistory = false;
	let isolated = false;
	for (const entry of entries) {
		if (entry.type === "custom" && entry.customType === COUNTRY_ENTRY) {
			const data = entry.data;
			const tagged = data && typeof data === "object" && "country" in data;
			const choice = tagged ? data.country : data;
			if (!isCountry(choice)) continue;
			if (!hasHistory) isolated = !!tagged && "isolated" in data && data.isolated === true;
			else if (choice !== country) isolated = false;
			country = choice;
		} else if (
			entry.type === "message" ||
			entry.type === "custom_message" ||
			entry.type === "compaction" ||
			entry.type === "branch_summary"
		) {
			hasHistory = true;
		}
	}
	return { country, hasHistory, isolated, blocked: hasHistory && !isolated };
}
