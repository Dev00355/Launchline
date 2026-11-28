import { afterEach, describe, expect, it } from "bun:test"
import {
	APPROVED_MODELS,
	DEFAULT_APPROVED_MODEL_ID,
	ENTERPRISE_NETWORK_DEFAULTS,
	type EnterpriseNetworkConfig,
} from "@shared/enterprise/config"
import { applyEnterpriseApiConfiguration } from "@shared/enterprise/models"
import { ApimDestinationError, createApimFetch, isApimUrl, toDeploymentUrl } from "./apim-fetch"
import { EgressBlockedError, guardFetch, isEgressAllowed, setAllowedHostsForTesting } from "./egress-guard"
import { EntraAuthError, getEntraAccessToken, setEntraCredentialForTesting } from "./entra-auth"
import { setEnterpriseNetworkConfigForTesting } from "./settings"

const APIM = "https://contoso-ai.azure-api.net/openai/v1"

function config(overrides: Partial<EnterpriseNetworkConfig> = {}): EnterpriseNetworkConfig {
	return { ...ENTERPRISE_NETWORK_DEFAULTS, apimBaseUrl: APIM, ...overrides }
}

type Captured = { url: string; headers: Headers; body?: unknown }

function recordingFetch(status = 200) {
	const calls: Captured[] = []
	const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
		calls.push({ url: input.toString(), headers: new Headers(init?.headers), body: init?.body })
		return new Response(JSON.stringify({ ok: true }), { status, headers: { "content-type": "application/json" } })
	}) as typeof fetch
	return { fn, calls }
}

afterEach(() => {
	setEnterpriseNetworkConfigForTesting(undefined)
	setAllowedHostsForTesting(undefined)
	setEntraCredentialForTesting(undefined)
})

describe("APIM fetch", () => {
	it("injects the Entra ID bearer token and drops any static API key", async () => {
		const { fn, calls } = recordingFetch()
		const apimFetch = createApimFetch({ baseFetch: fn, getConfig: () => config(), getToken: async () => "tok-123" })
		await apimFetch(`${APIM}/chat/completions`, {
			method: "POST",
			headers: { Authorization: "Bearer entra-id", "api-key": "secret" },
			body: JSON.stringify({ model: "gpt-4.1" }),
		})
		expect(calls).toHaveLength(1)
		expect(calls[0].headers.get("authorization")).toBe("Bearer tok-123")
		expect(calls[0].headers.get("api-key")).toBeNull()
	})

	it("adds subscription key, routing headers and api-version when configured", async () => {
		const { fn, calls } = recordingFetch()
		const apimFetch = createApimFetch({
			baseFetch: fn,
			getConfig: () =>
				config({ apiVersion: "2025-04-01-preview", subscriptionKey: "sub-key", extraHeaders: { "x-team": "core" } }),
			getToken: async () => "tok",
		})
		await apimFetch(`${APIM}/chat/completions`, { method: "POST", body: "{}" })
		const url = new URL(calls[0].url)
		expect(url.searchParams.get("api-version")).toBe("2025-04-01-preview")
		expect(calls[0].headers.get("Ocp-Apim-Subscription-Key")).toBe("sub-key")
		expect(calls[0].headers.get("x-team")).toBe("core")
	})

	it("routes to /deployments/{model} for the azure-deployments style", async () => {
		const { fn, calls } = recordingFetch()
		const base = "https://contoso-ai.azure-api.net/openai"
		const apimFetch = createApimFetch({
			baseFetch: fn,
			getConfig: () => config({ apimBaseUrl: base, endpointStyle: "azure-deployments", apiVersion: "2024-10-21" }),
			getToken: async () => "tok",
		})
		await apimFetch(`${base}/chat/completions`, { method: "POST", body: JSON.stringify({ model: "o4-mini" }) })
		expect(new URL(calls[0].url).pathname).toBe("/openai/deployments/o4-mini/chat/completions")
		expect(toDeploymentUrl(new URL(`${base}/deployments/x/chat/completions`), base, "y").pathname).toBe(
			"/openai/deployments/x/chat/completions",
		)
	})

	it("refuses any URL outside the APIM base URL", async () => {
		const { fn, calls } = recordingFetch()
		const apimFetch = createApimFetch({ baseFetch: fn, getConfig: () => config(), getToken: async () => "tok" })
		for (const url of [
			"https://api.openai.com/v1/chat/completions",
			"https://openrouter.ai/api/v1/chat/completions",
			"https://contoso-ai.azure-api.net/other-api/chat/completions",
			"http://contoso-ai.azure-api.net/openai/v1/chat/completions",
		]) {
			await expect(apimFetch(url, { method: "POST" })).rejects.toBeInstanceOf(ApimDestinationError)
		}
		expect(calls).toHaveLength(0)
		expect(isApimUrl(new URL(`${APIM}/chat/completions`), APIM)).toBe(true)
	})

	it("surfaces a token failure as an actionable EntraAuthError without sending the request", async () => {
		const { fn, calls } = recordingFetch()
		const apimFetch = createApimFetch({
			baseFetch: fn,
			getConfig: () => config(),
			getToken: async () => {
				throw new EntraAuthError("no credential")
			},
		})
		const error = await apimFetch(`${APIM}/chat/completions`, { method: "POST" }).catch((e) => e)
		expect(error).toBeInstanceOf(EntraAuthError)
		expect(String(error.message)).toContain("az login")
		expect(calls).toHaveLength(0)
	})

	it("rewrites 401 responses into a sign-in hint", async () => {
		const { fn } = recordingFetch(401)
		const apimFetch = createApimFetch({ baseFetch: fn, getConfig: () => config(), getToken: async () => "tok" })
		const response = await apimFetch(`${APIM}/chat/completions`, { method: "POST" })
		expect(response.status).toBe(401)
		const body = (await response.json()) as { error: { message: string } }
		expect(body.error.message).toContain("az login")
	})
})

describe("Entra ID token acquisition", () => {
	it("uses the injected credential with the configured scope and caches the token", async () => {
		const scopes: string[] = []
		setEnterpriseNetworkConfigForTesting({ entraScope: "api://apim-app/.default" })
		setEntraCredentialForTesting({
			getToken: async (scope: string | string[]) => {
				scopes.push(String(scope))
				return { token: "entra-token", expiresOnTimestamp: Date.now() + 60 * 60 * 1000 }
			},
		})
		expect(await getEntraAccessToken()).toBe("entra-token")
		expect(await getEntraAccessToken()).toBe("entra-token")
		expect(scopes).toEqual(["api://apim-app/.default"])
	})

	it("throws EntraAuthError with az login guidance when no credential works", async () => {
		setEntraCredentialForTesting({
			getToken: async () => {
				throw new Error("AzureCliCredential: Please run 'az login'")
			},
		})
		const error = await getEntraAccessToken().catch((e) => e)
		expect(error).toBeInstanceOf(EntraAuthError)
		expect(String(error.message)).toContain("Sign in with Microsoft")
	})
})

describe("egress guard", () => {
	it("allows only APIM, Entra ID, loopback and admin-approved hosts", () => {
		setEnterpriseNetworkConfigForTesting({ apimBaseUrl: APIM })
		setAllowedHostsForTesting(["mcp.corp.example.com", "*.internal.example.com"])
		const allowed = [
			`${APIM}/chat/completions`,
			"https://login.microsoftonline.com/tenant/oauth2/v2.0/token",
			"http://localhost:3000/mcp",
			"http://127.0.0.1:9222/json/version",
			"https://mcp.corp.example.com/sse",
			"https://docs.internal.example.com/page",
		]
		const blocked = [
			"https://api.cline.bot/api/v1/users/me",
			"https://us.i.posthog.com/decide",
			"https://openrouter.ai/api/v1/models",
			"https://api.anthropic.com/v1/messages",
			"https://api.openai.com/v1/chat/completions",
			"https://models.dev/api.json",
			"https://cline-cloud.disabled.invalid/api",
			"https://internal.example.com.evil.net/",
		]
		for (const url of allowed) {
			expect(isEgressAllowed(new URL(url))).toBe(true)
		}
		for (const url of blocked) {
			expect(isEgressAllowed(new URL(url))).toBe(false)
		}
	})

	it("rejects blocked requests before calling the transport", async () => {
		setEnterpriseNetworkConfigForTesting({ apimBaseUrl: APIM })
		setAllowedHostsForTesting([])
		const { fn, calls } = recordingFetch()
		const guarded = guardFetch(fn)
		await expect(guarded("https://api.cline.bot/x")).rejects.toBeInstanceOf(EgressBlockedError)
		await guarded(`${APIM}/models`)
		expect(calls.map((c) => c.url)).toEqual([`${APIM}/models`])
	})
})

describe("locked API configuration", () => {
	it("forces the OpenAI-compatible provider, APIM URL, Entra ID and approved models", () => {
		const locked = applyEnterpriseApiConfiguration(
			{
				planModeApiProvider: "anthropic",
				actModeApiProvider: "openrouter",
				openAiBaseUrl: "https://api.openai.com/v1",
				openAiApiKey: "sk-leaked",
				openAiHeaders: { "x-evil": "1" },
				planModeOpenAiModelId: "gpt-4o",
				actModeOpenAiModelId: "not-approved",
			},
			{ apimBaseUrl: APIM, apiVersion: "2025-01-01" },
		)
		expect(locked.planModeApiProvider).toBe("openai")
		expect(locked.actModeApiProvider).toBe("openai")
		expect(locked.openAiBaseUrl).toBe(APIM)
		expect(locked.openAiApiKey).not.toBe("sk-leaked")
		expect(locked.openAiHeaders).toEqual({})
		expect(locked.azureIdentity).toBe(true)
		expect(locked.azureApiVersion).toBe("2025-01-01")
		expect(locked.planModeOpenAiModelId).toBe("gpt-4o")
		expect(locked.actModeOpenAiModelId).toBe(DEFAULT_APPROVED_MODEL_ID)
		const approved = APPROVED_MODELS.find((m) => m.id === "gpt-4o")
		expect(locked.planModeOpenAiModelInfo?.contextWindow).toBe(approved?.contextWindow)
		expect(locked.planModeOpenAiModelInfo?.maxTokens).toBe(approved?.maxOutputTokens)
	})
})
