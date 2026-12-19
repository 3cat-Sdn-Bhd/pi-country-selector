import assert from "node:assert/strict";
import { test } from "node:test";
import { type Country } from "../src/country.ts";
import { COUNTRY_ENTRY, countryBranch, countryEntryData } from "../src/session.ts";

const selection = (country: Country) => ({
	type: "custom",
	customType: COUNTRY_ENTRY,
	data: countryEntryData(country),
});
const message = { type: "message" };

test("restores the country from the selected branch and defaults when there is no selection", () => {
	const malaysia = [selection("MY"), message];
	const philippines = [selection("PH"), message];
	assert.equal(countryBranch(malaysia).country, "MY");
	assert.equal(countryBranch(philippines).country, "PH");
	assert.equal(countryBranch([]).country, "MY");
	assert.equal(countryBranch(philippines).blocked, false);
});

test("requires a clean session for old or mixed-country history", () => {
	const legacySelection = { type: "custom", customType: COUNTRY_ENTRY, data: "PH" };
	assert.equal(countryBranch([legacySelection]).country, "PH");
	assert.equal(countryBranch([legacySelection]).blocked, false);
	assert.equal(countryBranch([legacySelection, message]).blocked, true);
	assert.equal(countryBranch([message, selection("MY")]).blocked, true);
	assert.equal(countryBranch([selection("MY"), message, selection("PH")]).blocked, true);
	assert.equal(countryBranch([selection("MY"), selection("PH"), message]).blocked, false);
});
