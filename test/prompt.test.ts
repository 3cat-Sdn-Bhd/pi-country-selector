import assert from "node:assert/strict";
import { test } from "node:test";
import { filterPromptKnowledge, isKnowledgePath } from "../src/prompt.ts";

function promptOptions() {
	return {
		customPrompt: "Follow the project instructions.",
		contextFiles: [{ path: "/kb/AGENTS.md", content: "Base my[Malaysia rules]ph[Philippines rules]" }],
		skills: [
			{ name: "shared", description: "Shared my[(MY)]ph[(PH)]", filePath: "/kb/.agents/skills/shared/SKILL.md" },
			{ name: "my-only", description: "my[Only for Malaysia]", filePath: "/kb/.agents/skills/my-only/SKILL.md" },
		],
	};
}

test("MY keeps every skill and filters context files and descriptions", () => {
	const options = promptOptions();
	filterPromptKnowledge(options, "MY", assert.fail);
	assert.equal(options.contextFiles[0].content, "Base Malaysia rules");
	assert.deepEqual(
		options.skills.map(({ description }) => description),
		["Shared (MY)", "Only for Malaysia"],
	);
});

test("PH drops a skill whose description is wholly MY", () => {
	const options = promptOptions();
	filterPromptKnowledge(options, "PH", assert.fail);
	assert.equal(options.contextFiles[0].content, "Base Philippines rules");
	assert.deepEqual(
		options.skills.map(({ description }) => description),
		["Shared (PH)"],
	);
});

test("withholds invalid knowledge sources and preserves the host prompt", () => {
	const options = promptOptions();
	options.contextFiles.push({ path: "/other/AGENTS.md", content: "my[unclosed" });
	options.skills.push({ name: "invalid", description: "ph[unclosed", filePath: "/other/SKILL.md" });
	const errors: string[] = [];
	filterPromptKnowledge(options, "PH", (path) => errors.push(path));
	assert.deepEqual(errors, ["/other/AGENTS.md", "/other/SKILL.md"]);
	assert.equal(options.customPrompt, "Follow the project instructions.");
	assert.equal(options.contextFiles.length, 1);
	assert.equal(options.skills.length, 1);
});

test("isKnowledgePath covers AGENTS.md and .agents/skills only", () => {
	const cwd = "/kb";
	assert.equal(isKnowledgePath("AGENTS.md", cwd), true);
	assert.equal(isKnowledgePath("/kb/AGENTS.md", cwd), true);
	assert.equal(isKnowledgePath(".agents/skills/x/SKILL.md", cwd), true);
	assert.equal(isKnowledgePath("/kb/.agents/skills/x/ref.md", cwd), true);
	assert.equal(isKnowledgePath("src/index.ts", cwd), false);
	assert.equal(isKnowledgePath("/other/.agents/skills/x/SKILL.md", cwd), false);
	assert.equal(isKnowledgePath("../AGENTS.md", cwd), false);
});
