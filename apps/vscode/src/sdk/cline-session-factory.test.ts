import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { CoreSessionConfig } from "@cline/core"
import * as LlmsModels from "@cline/llms"
import { ApiFormat } from "@shared/proto/cline/models"
import { Logger } from "@shared/services/Logger"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as netModule from "@/shared/net"
import {
	buildResumeSessionInput,
	buildSessionConfig,
	buildStartSessionInput,
	createHistoryItemFromSession,
	getDefaultModelIdForProvider,
	getHistoryItemById,
	normalizeSdkBaseUrl,
	resolveApiKey,
	resolveAzureProviderConfig,
	resolveProviderFetch,
	updateHistoryItem,
} from "./cline-session-factory"
import { parseProviderId } from "./model-catalog/provider-id"
import { createProviderConfigStore } from "./model-catalog/store"
import { normalizeProviderReasoningSettings } from "./provider-reasoning"

const mocks = vi.hoisted(() => {
	const providerSettingsManager = {
		getFilePath: vi.fn(() => path.join(tempDir, "settings", "providers.json")),
		getLastUsedProviderSettings: vi.fn(() => undefined),
		getProviderSettings: vi.fn((_providerId?: string) => undefined),
		saveProviderSettings: vi.fn(),
	}

	return {
		getDistinctId: vi.fn(() => "test-distinct-id"),
		getProviderSettingsManager: vi.fn(() => providerSettingsManager),
		providerSettingsManager,
		stateManager: {
			getApiConfiguration: vi.fn(() => ({
				actModeApiProvider: "anthropic",
				actModeApiModelId: "claude-sonnet-4-6",
				apiKey: "test-key",
			})),
			getGlobalSettingsKey: vi.fn((key: string): boolean | undefined => {
				if (key === "subagentsEnabled" || key === "useAutoCondense") {
					return false
				}
				return undefined
			}),
			setGlobalStateBatch: vi.fn(),
			setGlobalState: vi.fn(),
			setSecret: vi.fn(),
		},
	}
})

vi.mock("@/core/storage/StateManager", () => ({
	StateManager: {
		get: () => mocks.stateManager,
	},
}))

vi.mock("@/services/logging/distinctId", () => ({
	getDistinctId: mocks.getDistinctId,
}))

vi.mock("./provider-migration", () => ({
	getProviderSettingsManager: mocks.getProviderSettingsManager,
}))

vi.mock("@shared/services/Logger", () => ({
	Logger: {
		debug: vi.fn(),
		log: vi.fn(),
		warn: vi.fn(),
		error: vi.fn(),
	},
}))

// ---------------------------------------------------------------------------
// Test helpers
// ---------------------------------------------------------------------------

let tempDir: string
const previousGlobalSettingsPath = process.env.CLINE_GLOBAL_SETTINGS_PATH
const previousDataDir = process.env.CLINE_DATA_DIR

beforeEach(() => {
	tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cline-session-factory-"))
	process.env.CLINE_DATA_DIR = tempDir
	process.env.CLINE_GLOBAL_SETTINGS_PATH = path.join(tempDir, "global-settings.json")
	vi.clearAllMocks()
	LlmsModels.resetRegistry()
	mocks.stateManager.getApiConfiguration.mockReturnValue({
		actModeApiProvider: "anthropic",
		actModeApiModelId: "claude-sonnet-4-6",
		apiKey: "test-key",
	})
	mocks.stateManager.getGlobalSettingsKey.mockImplementation((key: string) => {
		if (key === "subagentsEnabled" || key === "useAutoCondense") {
			return false
		}
		return undefined
	})
	mocks.providerSettingsManager.getFilePath.mockReturnValue(path.join(tempDir, "settings", "providers.json"))
	mocks.providerSettingsManager.getLastUsedProviderSettings.mockReturnValue(undefined)
	mocks.providerSettingsManager.getProviderSettings.mockReturnValue(undefined)
	// clearAllMocks keeps implementations: re-pin the default so a test that
	// swaps in a real manager cannot leak it into later tests.
	mocks.getProviderSettingsManager.mockImplementation(() => mocks.providerSettingsManager)
})

afterEach(() => {
	process.env.CLINE_GLOBAL_SETTINGS_PATH = previousGlobalSettingsPath
	process.env.CLINE_DATA_DIR = previousDataDir
	fs.rmSync(tempDir, { recursive: true, force: true })
})

function writeJson(filePath: string, data: unknown): void {
	fs.mkdirSync(path.dirname(filePath), { recursive: true })
	fs.writeFileSync(filePath, JSON.stringify(data, null, 2))
}

function makeBaseConfig(overrides: Partial<CoreSessionConfig> = {}): CoreSessionConfig {
	return {
		providerId: "anthropic",
		modelId: "claude-sonnet-4-6",
		apiKey: "test-key",
		cwd: "/tmp/workspace",
		workspaceRoot: "/tmp/workspace",
		systemPrompt: "",
		mode: "act",
		enableTools: true,
		enableSpawnAgent: false,
		enableAgentTeams: false,
		...overrides,
	}
}

// ---------------------------------------------------------------------------
// provider/model defaults
// ---------------------------------------------------------------------------

describe("getDefaultModelIdForProvider", () => {
	it("uses the SDK provider catalog for the Cline default model", () => {
		expect(getDefaultModelIdForProvider("cline")).toBe(
			LlmsModels.MODEL_COLLECTIONS_BY_PROVIDER_ID.cline.provider.defaultModelId,
		)
	})

	it("uses the generated Gemini provider default", () => {
		expect(getDefaultModelIdForProvider("gemini")).toBe(
			LlmsModels.MODEL_COLLECTIONS_BY_PROVIDER_ID.gemini.provider.defaultModelId,
		)
	})

	it("returns undefined for unknown providers", () => {
		expect(getDefaultModelIdForProvider("unknown-provider")).toBeUndefined()
	})

	it("returns no default for local-model-source providers so a cloud-catalog model is never silently selected", () => {
		expect(getDefaultModelIdForProvider("ollama")).toBeUndefined()
		expect(getDefaultModelIdForProvider("lmstudio")).toBeUndefined()
	})

	it("resolves the OpenAI Compatible default through the extension's openai alias", () => {
		// The extension stores the OpenAI Compatible provider as "openai" while
		// the SDK catalog keys it as "openai-compatible". toSdkProviderId bridges
		// the two so the catalog default-model lookup resolves.
		expect(getDefaultModelIdForProvider("openai")).toBe("gpt-4o")
	})
})

// ---------------------------------------------------------------------------
// buildStartSessionInput
// ---------------------------------------------------------------------------

describe("buildStartSessionInput", () => {
	it("does not forward the prompt to start()", () => {
		const config = makeBaseConfig()
		const input = {
			prompt: "Hello, world!",
			cwd: "/tmp/workspace",
		}

		const result = buildStartSessionInput(config, input)

		expect(result.config).toBe(config)
		expect(result.prompt).toBeUndefined()
		expect(result.interactive).toBe(true)
		expect(result.userImages).toBeUndefined()
		expect(result.userFiles).toBeUndefined()
	})

	it("includes images and files when provided", () => {
		const config = makeBaseConfig()
		const input = {
			prompt: "Look at this",
			images: ["image1.png", "image2.jpg"],
			files: ["file1.ts"],
			cwd: "/tmp/workspace",
		}

		const result = buildStartSessionInput(config, input)

		expect(result.userImages).toEqual(["image1.png", "image2.jpg"])
		expect(result.userFiles).toEqual(["file1.ts"])
	})

	it("always sets interactive to true", () => {
		const config = makeBaseConfig()
		const input = { cwd: "/tmp/workspace" }

		const result = buildStartSessionInput(config, input)

		expect(result.interactive).toBe(true)
	})

	it("handles undefined prompt", () => {
		const config = makeBaseConfig()
		const input = { cwd: "/tmp/workspace" }

		const result = buildStartSessionInput(config, input)

		expect(result.prompt).toBeUndefined()
	})
})

// ---------------------------------------------------------------------------
// buildResumeSessionInput
// ---------------------------------------------------------------------------

describe("buildResumeSessionInput", () => {
	it("builds resume input with session ID and prompt", () => {
		const result = buildResumeSessionInput("session-123", "Continue the task")

		expect(result.sessionId).toBe("session-123")
		expect(result.prompt).toBe("Continue the task")
		expect(result.userImages).toBeUndefined()
		expect(result.userFiles).toBeUndefined()
	})

	it("includes images and files when provided", () => {
		const result = buildResumeSessionInput("session-123", "Look at this", ["img.png"], ["file.ts"])

		expect(result.userImages).toEqual(["img.png"])
		expect(result.userFiles).toEqual(["file.ts"])
	})
})

// ---------------------------------------------------------------------------
// normalizeSdkBaseUrl
// ---------------------------------------------------------------------------

describe("normalizeSdkBaseUrl", () => {
	it("treats blank base URLs as unset so SDK provider defaults can apply", () => {
		expect(normalizeSdkBaseUrl("openai-compatible", "")).toBeUndefined()
		expect(normalizeSdkBaseUrl("openai-compatible", "   ")).toBeUndefined()
	})

	it("passes Ollama origins through unchanged (the native-API vendor appends /api itself)", () => {
		expect(normalizeSdkBaseUrl("ollama", "http://localhost:11434")).toBe("http://localhost:11434")
		expect(normalizeSdkBaseUrl("ollama", "http://localhost:11434/")).toBe("http://localhost:11434/")
		// Legacy 4.0.x configs may carry the OpenAI-compat /v1 suffix; it is
		// preserved here and rewritten to /api by the vendor.
		expect(normalizeSdkBaseUrl("ollama", "http://localhost:11434/v1")).toBe("http://localhost:11434/v1")
	})

	it("preserves explicit user paths", () => {
		expect(normalizeSdkBaseUrl("openai", " https://example.com/custom ")).toBe("https://example.com/custom")
	})

	it("does not append a default path to OpenAI Compatible base URLs", () => {
		expect(normalizeSdkBaseUrl("openai", "https://example.com")).toBe("https://example.com")
		expect(normalizeSdkBaseUrl("openai", "http://localhost:8000/")).toBe("http://localhost:8000/")
		expect(normalizeSdkBaseUrl("openai-compatible", "https://example.com")).toBe("https://example.com")
		expect(normalizeSdkBaseUrl("openai", "https://example.com/v1")).toBe("https://example.com/v1")
	})

	it("inherits the AskSage default /server path when the custom URL has no path", () => {
		expect(normalizeSdkBaseUrl("asksage", "https://asksage.internal.example")).toBe("https://asksage.internal.example/server")
		expect(normalizeSdkBaseUrl("asksage", "https://asksage.internal.example/custom")).toBe(
			"https://asksage.internal.example/custom",
		)
	})
})

// ---------------------------------------------------------------------------
// resolveProviderFetch
// ---------------------------------------------------------------------------

describe("resolveProviderFetch", () => {

})

// ---------------------------------------------------------------------------
// normalizeProviderReasoningSettings
// ---------------------------------------------------------------------------

describe("normalizeProviderReasoningSettings", () => {
	it("does not emit reasoningEffort when thinking is disabled", () => {
		const result = normalizeProviderReasoningSettings({ enabled: false, effort: "medium" })

		expect(result).toEqual({ thinking: false })
	})

	it("treats effort none as disabled thinking", () => {
		const result = normalizeProviderReasoningSettings({ effort: "none" })

		expect(result).toEqual({ thinking: false })
	})

	it("passes enabled reasoning with a concrete effort", () => {
		const result = normalizeProviderReasoningSettings({ enabled: true, effort: "high" })

		expect(result).toEqual({ thinking: true, reasoningEffort: "high" })
	})

	it("leaves explicit effort-only settings enabled by SDK/provider defaults", () => {
		const result = normalizeProviderReasoningSettings({ effort: "medium" })

		expect(result).toEqual({ reasoningEffort: "medium" })
	})

	it("honors a migrated legacy budget as thinking-on with a derived effort", () => {
		expect(normalizeProviderReasoningSettings({ budgetTokens: 1024 })).toEqual({
			thinking: true,
			reasoningEffort: "low",
		})
		expect(normalizeProviderReasoningSettings({ budgetTokens: 6000 })).toEqual({
			thinking: true,
			reasoningEffort: "medium",
		})
		expect(normalizeProviderReasoningSettings({ budgetTokens: 32_767 })).toEqual({
			thinking: true,
			reasoningEffort: "high",
		})
	})

	it("derives an effort from the budget when enabled without an effort", () => {
		const result = normalizeProviderReasoningSettings({ enabled: true, budgetTokens: 4096 })

		expect(result).toEqual({ thinking: true, reasoningEffort: "medium" })
	})

	it("prefers an explicit effort over a stored budget", () => {
		const result = normalizeProviderReasoningSettings({ enabled: true, effort: "xhigh", budgetTokens: 1024 })

		expect(result).toEqual({ thinking: true, reasoningEffort: "xhigh" })
	})

	it("keeps disabled reasoning off even with a stored budget", () => {
		const result = normalizeProviderReasoningSettings({ enabled: false, budgetTokens: 4096 })

		expect(result).toEqual({ thinking: false })
	})
})

// ---------------------------------------------------------------------------
// buildSessionConfig
// ---------------------------------------------------------------------------

describe("buildSessionConfig", () => {

	it("resolves ClinePass from the shared Cline OAuth credentials", async () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "cline") {
				return undefined
			}
			return {
				provider: "cline",
				auth: {
					accessToken: "workos:shared-cline-token",
					refreshToken: "shared-refresh-token",
				},
			} as any
		})

		const apiKey = resolveApiKey("cline-pass", {
			actModeApiProvider: "cline-pass",
		} as any)

		expect(apiKey).toBe("workos:shared-cline-token")
		expect(mocks.providerSettingsManager.getProviderSettings).toHaveBeenCalledWith("cline")
	})

	it("preserves explicit ClinePass API keys from state before OAuth storage", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue({
			provider: "cline",
			auth: { accessToken: "workos:stored-token" },
		} as any)

		expect(resolveApiKey("cline-pass", { clineApiKey: "workos:configured-token" } as any)).toBe("workos:configured-token")
		expect(mocks.providerSettingsManager.getProviderSettings).not.toHaveBeenCalled()
	})

	it("preserves explicit Cline API keys from state before OAuth storage", () => {
		mocks.providerSettingsManager.getProviderSettings.mockReturnValue({
			provider: "cline",
			auth: { accessToken: "workos:stored-token" },
		} as any)

		expect(resolveApiKey("cline", { clineApiKey: "workos:configured-cline-token" } as any)).toBe(
			"workos:configured-cline-token",
		)
		expect(mocks.providerSettingsManager.getProviderSettings).not.toHaveBeenCalled()
	})

	it("resolves OpenAI Compatible API keys from migrated SDK provider settings", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "openai-compatible") {
				return undefined
			}
			return {
				provider: "openai-compatible",
				apiKey: "migrated-openai-compatible-key",
			} as any
		})

		expect(resolveApiKey("openai", {} as any)).toBe("migrated-openai-compatible-key")
		expect(mocks.providerSettingsManager.getProviderSettings).toHaveBeenCalledWith("openai-compatible")
	})

	it("resolves the LM Studio API key from provider settings, not the Anthropic key", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "lmstudio") {
				return undefined
			}
			return { provider: "lmstudio", apiKey: "lmstudio-key" } as any
		})

		expect(resolveApiKey("lmstudio", { apiKey: "anthropic-key" } as any)).toBe("lmstudio-key")
	})

	it("forwards Azure settings from legacy state and mirrors them into providers.json", async () => {
		mocks.stateManager.getApiConfiguration.mockReturnValue({
			actModeApiProvider: "openai",
			actModeOpenAiModelId: "gpt-5.6-terra",
			openAiApiKey: "azure-key",
			openAiBaseUrl: "https://example.openai.azure.com/openai/deployments/gpt-5.6-terra",
			azureApiVersion: "2025-01-01-preview",
		} as any)

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		// Without this the SDK gateway never appends ?api-version= to Azure
		// deployment URLs and Azure rejects every request with
		// "Resource not found" (#13655).
		expect(config.providerConfig).toMatchObject({
			providerId: "openai-compatible",
			azure: { apiVersion: "2025-01-01-preview" },
		})
		expect(mocks.providerSettingsManager.saveProviderSettings).toHaveBeenCalledWith(
			expect.objectContaining({
				provider: "openai-compatible",
				azure: { apiVersion: "2025-01-01-preview" },
			}),
			{ setLastUsed: false },
		)
	})

	it("falls back to the providers.json Azure settings when legacy state has none", async () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "openai-compatible") {
				return undefined
			}
			return {
				provider: "openai-compatible",
				apiKey: "azure-key",
				baseUrl: "https://example.openai.azure.com/openai/deployments/gpt-5.6-terra",
				azure: { apiVersion: "2025-04-01-preview", useIdentity: true },
			} as any
		})
		mocks.stateManager.getApiConfiguration.mockReturnValue({
			actModeApiProvider: "openai",
			actModeOpenAiModelId: "gpt-5.6-terra",
		} as any)

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect(config.providerConfig).toMatchObject({
			providerId: "openai-compatible",
			azure: { apiVersion: "2025-04-01-preview", useIdentity: true },
		})
		expect(mocks.providerSettingsManager.saveProviderSettings).not.toHaveBeenCalled()
	})

	it("treats a blank legacy Azure API version as unset and keeps the stored value", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "openai-compatible") {
				return undefined
			}
			return {
				provider: "openai-compatible",
				azure: { apiVersion: "2025-04-01-preview" },
			} as any
		})

		expect(resolveAzureProviderConfig({ azureApiVersion: "   " } as any)).toEqual({
			azure: { apiVersion: "2025-04-01-preview" },
		})
		expect(mocks.providerSettingsManager.saveProviderSettings).not.toHaveBeenCalled()
	})

	it("merges legacy Azure fields over the stored azure block when mirroring", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "openai-compatible") {
				return undefined
			}
			return {
				provider: "openai-compatible",
				apiKey: "stored-key",
				model: "gpt-5.6-terra",
				azure: { apiVersion: "2024-06-01", useIdentity: true },
			} as any
		})

		const resolved = resolveAzureProviderConfig({ azureApiVersion: "2025-01-01-preview" } as any)

		expect(resolved).toEqual({ azure: { apiVersion: "2025-01-01-preview", useIdentity: true } })
		// The mirror must preserve unrelated stored fields (key, model, ...).
		expect(mocks.providerSettingsManager.saveProviderSettings).toHaveBeenCalledWith(
			expect.objectContaining({
				provider: "openai-compatible",
				apiKey: "stored-key",
				model: "gpt-5.6-terra",
				azure: { apiVersion: "2025-01-01-preview", useIdentity: true },
			}),
			{ setLastUsed: false },
		)
	})

	it("mirrors Azure settings through the real ProviderSettingsManager (schema round-trip)", async () => {
		// The mocked-manager tests above cannot catch a mirror payload that the
		// real ProviderSettingsSchema.parse would reject (the resolver swallows
		// save failures), so exercise the real manager against a temp file.
		// Import the built package by file path: the bare "@cline/core"
		// specifier is aliased to an in-memory stub in vitest.config.ts (which
		// validates nothing), and importing SDK *source* would pull it into
		// this project's tsc program (TS6059: outside rootDir).
		const { ProviderSettingsManager } = await import("../../node_modules/@cline/core/dist/index.js")
		const realManager = new ProviderSettingsManager({
			filePath: path.join(tempDir, "settings", "providers.json"),
		})
		// Reporter's #13655 state: entry written by the CLI onboarding (key,
		// base URL, model) but no azure block.
		realManager.saveProviderSettings(
			{
				provider: "openai-compatible",
				apiKey: "azure-key",
				model: "gpt-5.6-terra",
				baseUrl: "https://example.openai.azure.com/openai/deployments/gpt-5.6-terra",
			},
			{ setLastUsed: false },
		)
		mocks.getProviderSettingsManager.mockReturnValue(realManager as never)

		const resolved = resolveAzureProviderConfig({ azureApiVersion: "2025-01-01-preview" } as any)

		expect(resolved).toEqual({ azure: { apiVersion: "2025-01-01-preview" } })
		const persisted = realManager.getProviderSettings("openai-compatible")
		expect(persisted).toMatchObject({
			provider: "openai-compatible",
			apiKey: "azure-key",
			model: "gpt-5.6-terra",
			baseUrl: "https://example.openai.azure.com/openai/deployments/gpt-5.6-terra",
			azure: { apiVersion: "2025-01-01-preview" },
		})
		// Assert on the file, not just the manager: the in-memory vitest stub
		// would satisfy the manager-level assertions too, but only the real
		// manager persists to disk.
		const onDisk = JSON.parse(fs.readFileSync(path.join(tempDir, "settings", "providers.json"), "utf8"))
		expect(onDisk.providers["openai-compatible"].settings.azure).toEqual({ apiVersion: "2025-01-01-preview" })
	})

	it("requests the reasoning the settings UI shows, through the real ProviderSettingsManager", async () => {
		// The settings UI shows `store.read().reasoningEffort` and saves the
		// user's pick through `store.write`; the session must request exactly
		// what is shown for every pick, including after clearing back to the
		// provider default. Uses the real manager so the schema round-trip of
		// each saved shape is exercised (see the Azure round-trip test above).
		const { ProviderSettingsManager } = await import("../../node_modules/@cline/core/dist/index.js")
		const realManager = new ProviderSettingsManager({
			filePath: path.join(tempDir, "settings", "providers.json"),
		})
		realManager.saveProviderSettings(
			{
				provider: "openai-compatible",
				apiKey: "azure-key",
				model: "gpt-6-sol",
				baseUrl: "https://example.openai.azure.com/openai/v1",
			},
			{ setLastUsed: false },
		)
		mocks.getProviderSettingsManager.mockReturnValue(realManager as never)
		mocks.stateManager.getApiConfiguration.mockReturnValue({
			actModeApiProvider: "openai",
			actModeOpenAiModelId: "gpt-6-sol",
			openAiApiKey: "azure-key",
			openAiBaseUrl: "https://example.openai.azure.com/openai/v1",
		} as any)
		const store = createProviderConfigStore()
		const providerId = parseProviderId("openai")

		const shownAndRequested = async () => {
			const config = await buildSessionConfig({ cwd: "/tmp/workspace" })
			return {
				shown: store.read(providerId).reasoningEffort,
				thinking: config.thinking,
				reasoningEffort: config.reasoningEffort,
			}
		}

		expect(await shownAndRequested()).toEqual({ shown: undefined, thinking: undefined, reasoningEffort: undefined })

		store.write(providerId, { reasoning: { enabled: false, effort: "none" } })
		expect(await shownAndRequested()).toEqual({ shown: "none", thinking: false, reasoningEffort: undefined })

		store.write(providerId, { reasoning: { enabled: true, effort: "high" } })
		expect(await shownAndRequested()).toEqual({ shown: "high", thinking: true, reasoningEffort: "high" })

		store.write(providerId, { reasoning: null })
		expect(await shownAndRequested()).toEqual({ shown: undefined, thinking: undefined, reasoningEffort: undefined })
		expect(realManager.getProviderSettings("openai-compatible")).not.toHaveProperty("reasoning")

		// The CLI saves a bare `{ enabled: true }`; the gateway requests medium
		// for it, so it must not read as Default (which could then not clear it).
		store.write(providerId, { reasoning: { enabled: true } })
		expect(await shownAndRequested()).toEqual({ shown: "medium", thinking: true, reasoningEffort: undefined })
	})

	it("does not rewrite providers.json when the stored Azure settings already match", () => {
		mocks.providerSettingsManager.getProviderSettings.mockImplementation((providerId?: string) => {
			if (providerId !== "openai-compatible") {
				return undefined
			}
			return {
				provider: "openai-compatible",
				azure: { apiVersion: "2025-01-01-preview" },
			} as any
		})

		const resolved = resolveAzureProviderConfig({ azureApiVersion: "2025-01-01-preview" } as any)

		expect(resolved).toEqual({ azure: { apiVersion: "2025-01-01-preview" } })
		expect(mocks.providerSettingsManager.saveProviderSettings).not.toHaveBeenCalled()
	})

	// Regression test for cline/cline#13464: undici's default 5-minute
	// idle-body timeout (UND_ERR_BODY_TIMEOUT) killed LM Studio requests
	// mid-stream even while the local server was actively generating tokens.

	it("omits apiLine for unrecognized values", async () => {
		mocks.stateManager.getApiConfiguration.mockReturnValue({
			actModeApiProvider: "qwen",
			actModeApiModelId: "qwen-plus-latest",
			qwenApiKey: "qwen-key",
			qwenApiLine: "mars",
		} as any)

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect(config.providerConfig).not.toHaveProperty("apiLine")
	})

	it("exposes knownModels at the top level so manual compaction can budget against the model catalog", async () => {
		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		const providerConfigKnownModels = (config.providerConfig as { knownModels?: Record<string, unknown> }).knownModels
		expect(providerConfigKnownModels).toBeDefined()
		expect(config.knownModels).toBe(providerConfigKnownModels)
	})


	it("keeps -1 OpenAI Compatible values out of request settings and fallback knownModels", async () => {
		mocks.stateManager.getApiConfiguration.mockReturnValue({
			actModeApiProvider: "openai",
			actModeOpenAiModelId: "custom-reasoner",
			openAiApiKey: "openai-compatible-key",
			openAiBaseUrl: "https://openai-compatible.example/v1",
			actModeOpenAiModelInfo: { supportsPromptCache: false },
		} as any)
		createProviderConfigStore().commitSelection(parseProviderId("openai"), "act", {
			providerId: parseProviderId("openai"),
			modelId: "custom-reasoner",
			overrides: {
				name: "Custom Reasoner",
				maxTokens: -1,
				temperature: -1,
			},
		})

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect((config as any).maxTokensPerTurn).toBeUndefined()
		expect((config.providerConfig as any).maxOutputTokens).toBeUndefined()
		expect((config as any).temperature).toBeUndefined()
		const knownModel = (config.providerConfig as any).knownModels["custom-reasoner"]
		expect(knownModel).not.toHaveProperty("maxTokens")
		expect(knownModel).not.toHaveProperty("temperature", -1)
	})

	it("enables agentic SDK compaction when global useAutoCondense is true", async () => {
		mocks.stateManager.getGlobalSettingsKey.mockImplementation((key: string) => {
			if (key === "useAutoCondense") {
				return true
			}
			if (key === "subagentsEnabled") {
				return false
			}
			return undefined
		})

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect(config.compaction).toEqual({
			enabled: true,
			strategy: "agentic",
		})
	})

	it("uses the configured SDK compaction strategy when auto condense is enabled", async () => {
		writeJson(process.env.CLINE_GLOBAL_SETTINGS_PATH!, { compactionStrategy: "basic" })
		mocks.stateManager.getGlobalSettingsKey.mockImplementation((key: string) => {
			if (key === "useAutoCondense") {
				return true
			}
			if (key === "subagentsEnabled") {
				return false
			}
			return undefined
		})

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect(config.compaction).toEqual({
			enabled: true,
			strategy: "basic",
		})
	})

	it("falls back to agentic SDK compaction for an invalid stored strategy", async () => {
		writeJson(process.env.CLINE_GLOBAL_SETTINGS_PATH!, { compactionStrategy: "invalid" })
		mocks.stateManager.getGlobalSettingsKey.mockImplementation((key: string) => {
			if (key === "useAutoCondense") {
				return true
			}
			if (key === "subagentsEnabled") {
				return false
			}
			return undefined
		})

		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect(config.compaction).toEqual({
			enabled: true,
			strategy: "agentic",
		})
	})

	it("does not enable SDK compaction when global useAutoCondense is false", async () => {
		const config = await buildSessionConfig({ cwd: "/tmp/workspace" })

		expect(config.compaction).toBeUndefined()
	})

	it("lets task useAutoCondense override the global setting", async () => {
		let globalUseAutoCondense = true
		mocks.stateManager.getGlobalSettingsKey.mockImplementation((key: string) => {
			if (key === "useAutoCondense") {
				return globalUseAutoCondense
			}
			if (key === "subagentsEnabled") {
				return false
			}
			return undefined
		})

		// Task `false` overrides global `true`.
		const disabledConfig = await buildSessionConfig({
			cwd: "/tmp/workspace",
			taskSettings: { useAutoCondense: false },
		})

		// Task `true` overrides global `false`.
		globalUseAutoCondense = false
		const enabledConfig = await buildSessionConfig({
			cwd: "/tmp/workspace",
			taskSettings: { useAutoCondense: true },
		})

		expect(disabledConfig.compaction).toBeUndefined()
		expect(enabledConfig.compaction).toEqual({
			enabled: true,
			strategy: "agentic",
		})
	})

	it("emits the shared mode-tag instructions in both act and plan system prompts", async () => {
		mocks.stateManager.getApiConfiguration.mockReturnValue({} as any)

		const actConfig = await buildSessionConfig({ cwd: "/tmp/workspace", mode: "act" })
		const planConfig = await buildSessionConfig({ cwd: "/tmp/workspace", mode: "plan" })

		// The shared prompt builder now owns the mode semantics: the
		// <user_input mode> / <mode_notice> explanation goes to both modes, the
		// plan-mode contract (read-only run_commands included) only to plan.
		expect(actConfig.systemPrompt).toContain("# Plan / Act Modes")
		expect(actConfig.systemPrompt).toContain("<mode_notice>")
		expect(actConfig.systemPrompt).not.toContain("# Plan Mode\n")

		expect(planConfig.systemPrompt).toContain("# Plan / Act Modes")
		expect(planConfig.systemPrompt).toContain("# Plan Mode\n")
		expect(planConfig.systemPrompt).toContain(
			"run_commands tool remains available in plan mode strictly for read-only inspection",
		)
		// Unlike the CLI, the extension never exposes switch_to_act_mode: the
		// plan contract must direct the model to the manual Plan/Act toggle
		// instead of a tool it does not have.
		expect(planConfig.systemPrompt).not.toContain("switch_to_act_mode")
		expect(planConfig.systemPrompt).toContain("Plan/Act toggle")
	})

})

// ---------------------------------------------------------------------------
// createHistoryItemFromSession
// ---------------------------------------------------------------------------

describe("createHistoryItemFromSession", () => {
	it("creates a HistoryItem from session data", () => {
		const item = createHistoryItemFromSession(
			"session-abc",
			"Fix the bug in main.ts",
			"claude-sonnet-4-6",
			"/home/user/project",
		)

		expect(item.id).toBe("session-abc")
		expect(item.task).toBe("Fix the bug in main.ts")
		expect(item.modelId).toBe("claude-sonnet-4-6")
		expect(item.cwdOnTaskInitialization).toBe("/home/user/project")
		expect(item.tokensIn).toBe(0)
		expect(item.tokensOut).toBe(0)
		expect(item.totalCost).toBe(0)
		expect(item.ts).toBeGreaterThan(0)
	})

	it("handles missing optional fields", () => {
		const item = createHistoryItemFromSession("session-xyz", "Simple task")

		expect(item.modelId).toBeUndefined()
		expect(item.cwdOnTaskInitialization).toBeUndefined()
	})

	it("creates unique timestamps for different calls", () => {
		const item1 = createHistoryItemFromSession("s1", "Task 1")
		const item2 = createHistoryItemFromSession("s2", "Task 2")

		// Timestamps should be at least as large (may be same if called in same ms)
		expect(item2.ts).toBeGreaterThanOrEqual(item1.ts)
	})
})

// ---------------------------------------------------------------------------
// getHistoryItemById
// ---------------------------------------------------------------------------

describe("getHistoryItemById", () => {
	it("returns undefined when task is not found", () => {
		const result = getHistoryItemById("nonexistent", tempDir)
		expect(result).toBeUndefined()
	})

	it("finds a task by ID", () => {
		const history = [
			{ id: "task-1", ts: Date.now(), task: "First task", tokensIn: 0, tokensOut: 0, totalCost: 0 },
			{ id: "task-2", ts: Date.now(), task: "Second task", tokensIn: 0, tokensOut: 0, totalCost: 0 },
		]
		writeJson(path.join(tempDir, "state", "taskHistory.json"), history)

		const result = getHistoryItemById("task-2", tempDir)
		expect(result).toBeDefined()
		expect(result?.id).toBe("task-2")
		expect(result?.task).toBe("Second task")
	})

	it("returns undefined for empty history", () => {
		writeJson(path.join(tempDir, "state", "taskHistory.json"), [])

		const result = getHistoryItemById("task-1", tempDir)
		expect(result).toBeUndefined()
	})
})

// ---------------------------------------------------------------------------
// updateHistoryItem
// ---------------------------------------------------------------------------

describe("updateHistoryItem", () => {
	it("adds a new item to history", () => {
		writeJson(path.join(tempDir, "state", "taskHistory.json"), [])

		const newItem: import("@shared/HistoryItem").HistoryItem = {
			id: "task-new",
			ts: Date.now(),
			task: "New task",
			tokensIn: 100,
			tokensOut: 50,
			totalCost: 0.01,
		}

		const result = updateHistoryItem(newItem, tempDir)
		expect(result).toHaveLength(1)
		expect(result[0].id).toBe("task-new")
	})

	it("updates an existing item in history", () => {
		const existingItem = {
			id: "task-1",
			ts: Date.now(),
			task: "Original task",
			tokensIn: 0,
			tokensOut: 0,
			totalCost: 0,
		}
		writeJson(path.join(tempDir, "state", "taskHistory.json"), [existingItem])

		const updatedItem = {
			...existingItem,
			tokensIn: 500,
			tokensOut: 250,
			totalCost: 0.05,
		}

		const result = updateHistoryItem(updatedItem, tempDir)
		expect(result).toHaveLength(1)
		expect(result[0].tokensIn).toBe(500)
		expect(result[0].totalCost).toBe(0.05)
	})

	it("prepends new items to the beginning of history", () => {
		const existingItem = {
			id: "task-old",
			ts: Date.now() - 1000,
			task: "Old task",
			tokensIn: 0,
			tokensOut: 0,
			totalCost: 0,
		}
		writeJson(path.join(tempDir, "state", "taskHistory.json"), [existingItem])

		const newItem = {
			id: "task-new",
			ts: Date.now(),
			task: "New task",
			tokensIn: 0,
			tokensOut: 0,
			totalCost: 0,
		}

		const result = updateHistoryItem(newItem, tempDir)
		expect(result).toHaveLength(2)
		expect(result[0].id).toBe("task-new")
		expect(result[1].id).toBe("task-old")
	})
})
