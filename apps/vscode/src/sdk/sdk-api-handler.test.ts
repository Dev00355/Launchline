import { CORE_BUILD_VERSION } from "@cline/core"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { version as extensionVersion } from "../../package.json"
import { buildSdkProviderConfig } from "./sdk-api-handler"

const mocks = vi.hoisted(() => {
	const providerSettingsManager = {
		getProviderSettings: vi.fn(),
	}
	return {
		getProviderSettingsManager: vi.fn(() => providerSettingsManager),
		providerSettingsManager,
	}
})

vi.mock("./provider-migration", () => ({
	getProviderSettingsManager: mocks.getProviderSettingsManager,
}))

vi.mock("@shared/services/Logger", () => ({
	Logger: {
		warn: vi.fn(),
	},
}))

describe("buildSdkProviderConfig", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

})

describe("buildSdkProviderConfig (enterprise lock-down)", () => {
	it("always targets the OpenAI-compatible provider on the APIM gateway, whatever was stored", () => {
		const config = buildSdkProviderConfig(
			{
				actModeApiProvider: "anthropic",
				planModeApiProvider: "openrouter",
				openAiBaseUrl: "https://api.openai.com/v1",
				apiKey: "sk-ant-leaked",
			},
			"act",
		)
		expect(config.providerId).toBe("openai-compatible")
		expect(config.baseUrl).toMatch(/^https:\/\/.+\.azure-api\.net\//)
		expect(config.apiKey).not.toBe("sk-ant-leaked")
		expect(config.headers).toBeUndefined()
		expect(typeof config.fetch).toBe("function")
	})
})
