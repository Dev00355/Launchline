import { afterEach, describe, expect, it } from "bun:test"
import fs from "fs/promises"
import os from "os"
import path from "path"
import "@/utils/path" // installs String.prototype.toPosix, as the extension does at activation
import { createRuleFile } from "@core/context/instructions/user-instructions/rule-helpers"
import { ClineIgnoreController } from "@/core/ignore/ClineIgnoreController"

const dirs: string[] = []
async function tempWorkspace(): Promise<string> {
	const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "launchline-rules-")))
	dirs.push(dir)
	return dir
}

afterEach(async () => {
	await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })))
})

describe("branded rules folder (.launchlinerules)", () => {
	it("creates new workspace rules and workflows under .launchlinerules", async () => {
		const cwd = await tempWorkspace()
		const rule = await createRuleFile(false, "style.md", cwd, "cline")
		expect(rule.filePath).toBe(path.join(cwd, ".launchlinerules", "style.md"))
		const workflow = await createRuleFile(false, "release.md", cwd, "workflow")
		expect(workflow.filePath).toBe(path.join(cwd, ".launchlinerules", "workflows", "release.md"))
	})

	it("leaves an existing legacy .clinerules folder untouched", async () => {
		const cwd = await tempWorkspace()
		await fs.mkdir(path.join(cwd, ".clinerules"))
		await fs.writeFile(path.join(cwd, ".clinerules", "legacy.md"), "legacy")
		await createRuleFile(false, "new.md", cwd, "cline")
		expect(await fs.readFile(path.join(cwd, ".clinerules", "legacy.md"), "utf8")).toBe("legacy")
		expect(await fs.readdir(path.join(cwd, ".launchlinerules"))).toContain("new.md")
	})
})

describe("ignore files (.launchlineignore with .clineignore fallback)", () => {
	it("applies patterns from both files and protects both files", async () => {
		const cwd = await tempWorkspace()
		await fs.writeFile(path.join(cwd, ".launchlineignore"), "secrets/\n")
		await fs.writeFile(path.join(cwd, ".clineignore"), "*.pem\n")
		const controller = new ClineIgnoreController(cwd)
		await controller.initialize()
		try {
			expect(controller.validateAccess(path.join(cwd, "secrets", "db.txt"))).toBe(false)
			expect(controller.validateAccess(path.join(cwd, "certs", "key.pem"))).toBe(false)
			expect(controller.validateAccess(path.join(cwd, ".launchlineignore"))).toBe(false)
			expect(controller.validateAccess(path.join(cwd, ".clineignore"))).toBe(false)
			expect(controller.validateAccess(path.join(cwd, "src", "index.ts"))).toBe(true)
		} finally {
			controller.dispose()
		}
	})

	it("still honours a legacy .clineignore on its own", async () => {
		const cwd = await tempWorkspace()
		await fs.writeFile(path.join(cwd, ".clineignore"), "build/\n")
		const controller = new ClineIgnoreController(cwd)
		await controller.initialize()
		try {
			expect(controller.validateAccess(path.join(cwd, "build", "out.js"))).toBe(false)
			expect(controller.validateAccess(path.join(cwd, "src", "index.ts"))).toBe(true)
		} finally {
			controller.dispose()
		}
	})
})
