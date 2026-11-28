import { describe, expect, it } from "bun:test"
import { CLINE_CLOUD_DISABLED_BASE_URL, ClineEndpoint, ClineEnv, Environment } from "../config"

describe("ClineEndpoint (enterprise build: Cline Cloud disabled)", () => {
	it("always reports self-hosted mode, even before initialization", () => {
		expect(ClineEndpoint.isSelfHosted()).toBe(true)
	})

	it("points every Cline endpoint at the non-resolvable .invalid host", async () => {
		await ClineEndpoint.initialize("/nonexistent-extension-path")
		const config = ClineEnv.config()
		expect(config.environment).toBe(Environment.selfHosted)
		for (const url of [config.appBaseUrl, config.apiBaseUrl, config.mcpBaseUrl]) {
			expect(url.startsWith(CLINE_CLOUD_DISABLED_BASE_URL)).toBe(true)
			expect(new URL(url).hostname.endsWith(".invalid")).toBe(true)
			expect(url).not.toContain("cline.bot")
		}
	})

	it("refuses to switch environments", async () => {
		await ClineEndpoint.initialize("/nonexistent-extension-path")
		expect(() => ClineEnv.setEnvironment("production")).toThrow(/disabled/)
	})
})
