import { ENTERPRISE_BRAND, type EnterpriseNetworkConfig } from "@shared/enterprise/config"
import { Logger } from "@/shared/services/Logger"
import { EntraAuthError, getEntraAccessToken, invalidateEntraTokenCache } from "./entra-auth"
import { getEnterpriseNetworkConfig } from "./settings"

type FetchInput = Parameters<typeof fetch>[0]
type FetchInit = Parameters<typeof fetch>[1]
type FetchWithPreconnect = typeof fetch & { preconnect?: (...args: unknown[]) => unknown }

/** Raised when code tries to send model traffic anywhere except the APIM gateway. */
export class ApimDestinationError extends Error {
	constructor(url: string) {
		super(
			`${ENTERPRISE_BRAND.productName} blocked a request to ${url}: model traffic may only go to the company Azure API Management gateway.`,
		)
		this.name = "ApimDestinationError"
	}
}

function toUrl(input: FetchInput): URL {
	if (input instanceof URL) {
		return new URL(input.toString())
	}
	if (typeof input === "string") {
		return new URL(input)
	}
	return new URL((input as Request).url)
}

/** True when `url` is on the APIM origin and under the configured base path. */
export function isApimUrl(url: URL, apimBaseUrl: string): boolean {
	let base: URL
	try {
		base = new URL(apimBaseUrl)
	} catch {
		return false
	}
	if (url.protocol !== "https:" && !(url.protocol === "http:" && isLoopback(base.hostname))) {
		return false
	}
	if (url.origin !== base.origin) {
		return false
	}
	const basePath = base.pathname.replace(/\/+$/, "")
	return basePath === "" || url.pathname === basePath || url.pathname.startsWith(`${basePath}/`)
}

function isLoopback(hostname: string): boolean {
	return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
}

function readModelFromBody(body: unknown): string | undefined {
	if (typeof body !== "string") {
		return undefined
	}
	try {
		const parsed = JSON.parse(body) as { model?: unknown }
		return typeof parsed.model === "string" ? parsed.model : undefined
	} catch {
		return undefined
	}
}

/**
 * Rewrite `{base}/chat/completions` to `{base}/deployments/{model}/chat/completions`
 * for APIM APIs imported from the classic Azure OpenAI specification.
 */
export function toDeploymentUrl(url: URL, apimBaseUrl: string, model: string | undefined): URL {
	if (!model) {
		return url
	}
	const basePath = new URL(apimBaseUrl).pathname.replace(/\/+$/, "")
	const relative = url.pathname.slice(basePath.length)
	if (relative.startsWith("/deployments/")) {
		return url
	}
	const rewritten = new URL(url.toString())
	rewritten.pathname = `${basePath}/deployments/${encodeURIComponent(model)}${relative}`
	return rewritten
}

async function friendlyAuthFailure(response: Response): Promise<Response> {
	let upstream = ""
	try {
		upstream = (await response.clone().text()).slice(0, 500)
	} catch {
		// ignore
	}
	const message =
		response.status === 401
			? `${ENTERPRISE_BRAND.productName}: the company AI gateway rejected your Microsoft Entra ID token (HTTP 401). ` +
				'Your session may have expired — run `az login` or the "Sign in with Microsoft" command, then retry.'
			: `${ENTERPRISE_BRAND.productName}: access to this model was denied by the company AI gateway (HTTP 403). ` +
				`You may not be entitled to it yet; contact ${ENTERPRISE_BRAND.supportContact}.`
	Logger.warn(`[ApimFetch] Gateway returned ${response.status}: ${upstream}`)
	const headers = new Headers(response.headers)
	headers.set("content-type", "application/json")
	headers.delete("content-length")
	headers.delete("content-encoding")
	return new Response(JSON.stringify({ error: { message, code: String(response.status), upstream } }), {
		status: response.status,
		statusText: response.statusText,
		headers,
	})
}

export interface ApimFetchOptions {
	/** Underlying transport (proxy/CA-aware fetch). Defaults to global fetch. */
	baseFetch?: typeof fetch
	/** Configuration source; defaults to the effective enterprise settings. */
	getConfig?: () => EnterpriseNetworkConfig
	/** Token source; defaults to Microsoft Entra ID via @azure/identity. */
	getToken?: () => Promise<string>
}

/**
 * Create the fetch used for every LLM request. It:
 *  - refuses any URL outside the configured APIM base URL (defense in depth);
 *  - attaches a fresh Microsoft Entra ID bearer token (replacing any API key);
 *  - adds the APIM subscription key and routing headers when configured;
 *  - appends `api-version` and applies deployment-path routing when required;
 *  - turns 401/403 responses into actionable messages for the chat UI.
 */
export function createApimFetch(options: ApimFetchOptions = {}): typeof fetch {
	const baseFetch = options.baseFetch ?? globalThis.fetch
	const getConfig = options.getConfig ?? getEnterpriseNetworkConfig
	const getToken = options.getToken ?? getEntraAccessToken

	const apimFetch = (async (input: FetchInput, init?: FetchInit) => {
		const config = getConfig()
		let url = toUrl(input)
		if (!isApimUrl(url, config.apimBaseUrl)) {
			Logger.error(`[ApimFetch] Blocked non-APIM request to ${url.origin}${url.pathname}`)
			throw new ApimDestinationError(`${url.origin}${url.pathname}`)
		}

		const request = input instanceof Request ? input : undefined
		const body = init?.body ?? (request ? await request.clone().text() : undefined)

		if (config.endpointStyle === "azure-deployments") {
			url = toDeploymentUrl(url, config.apimBaseUrl, readModelFromBody(body))
		}
		if (config.apiVersion && !url.searchParams.has("api-version")) {
			url.searchParams.set("api-version", config.apiVersion)
		}

		let token: string
		try {
			token = await getToken()
		} catch (error) {
			throw error instanceof EntraAuthError ? error : new EntraAuthError(String(error))
		}

		const headers = new Headers(request?.headers)
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value))
		// Never forward a static API key: the Entra ID token is the only credential.
		headers.delete("api-key")
		headers.set("authorization", `Bearer ${token}`)
		for (const [key, value] of Object.entries(config.extraHeaders)) {
			headers.set(key, value)
		}
		if (config.subscriptionKey) {
			headers.set(config.subscriptionKeyHeader, config.subscriptionKey)
		}

		const response = await baseFetch(url.toString(), {
			...(request ? { method: request.method, signal: request.signal } : {}),
			...init,
			headers,
			body,
		})
		if (response.status === 401) {
			invalidateEntraTokenCache()
		}
		if (response.status === 401 || response.status === 403) {
			return friendlyAuthFailure(response)
		}
		return response
	}) as FetchWithPreconnect

	const preconnect = (baseFetch as FetchWithPreconnect).preconnect
	apimFetch.preconnect = typeof preconnect === "function" ? preconnect.bind(baseFetch) : () => undefined
	return apimFetch as typeof fetch
}
