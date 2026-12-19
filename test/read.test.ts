import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { countryReadOperations } from "../src/read.ts";

test("supplies the same filtered text to both read modes", async (t) => {
	const cwd = await mkdtemp(join(tmpdir(), "country-read-"));
	t.after(() => rm(cwd, { recursive: true, force: true }));
	const path = join(cwd, "AGENTS.md");
	await writeFile(path, "Shared\n:::my\nMalaysia\n:::\n:::ph\nPhilippines\n:::\n");
	const { operations } = countryReadOperations(cwd, "PH", new Set(), async () => undefined);
	await operations.access(path);
	await operations.detectImageMimeType(path);
	assert.equal((await operations.readFile(path)).toString(), "Shared\nPhilippines\n");
	const chunks = [];
	for await (const chunk of operations.createReadStream(path)) chunks.push(chunk);
	assert.equal(Buffer.concat(chunks).toString(), "Shared\nPhilippines\n");
});
