import { ENTERPRISE_BRAND, ENTERPRISE_IDENTITY_HOSTS, ENTERPRISE_SETTING_KEYS } from "@shared/enterprise/config"
import { getEnterpriseNetworkConfig } from "./settings"

/**
 * Egress guard for this extension's own code.
 *
 * esbuild injects `guardedFetch` (see `egress-inject.ts` and esbuild.mjs) in
 * place of every free `fetch` reference in the bundle, `@/shared/net` wraps its
 * transports with it, and `installAxiosEgressGuard` covers axios. Only this
 * extension's bundle is affected; other extensions sharing the extension host
 * keep the untouched global `fetch`.
 *
 * Allowed destinations:
 *   - the Azure APIM gateway host (effective `apimBaseUrl`);
 *   - Microsoft Entra ID token endpoints;
 *   - loopback (local MCP servers, the local browser DevTools endpoint, dev servers);
 *   - hosts an administrator approves via the machine-scoped
 *     `<prefix>.network.allowedHosts` setting (exact host or `*.suffix`).
 * Everything else is refused before a socket is opened.
 */

export const ALLOWED_HOSTS_SETTING = `${ENTERPRISE_BRAND.commandPrefix}.network.allowedHosts`

export class EgressBlockedError extends Error {
	constructor(readonly destination: string) {
		super(
			`${ENTERPRISE_BRAND.productName} blocked an outbound request to ${destination}. ` +
				"Only the company AI gateway and Microsoft Entra ID are reachable from this extension. " +
				`Ask an administrator to add the host to "${ALLOWED_HOSTS_SETTING}" if it is an approved internal service.`,
		)
		this.name = "EgressBlockedError"
	}
}

type BlockedListener = (destination: string) => void
const blockedListeners = new Set<BlockedListener>()

/** Observe blocked requests (used to log them to the output channel). */
export function onEgressBlocked(listener: BlockedListener): () => void {
	blockedListeners.add(listener)
	return () => blockedListeners.delete(listener)
}

let extraAllowedHostsForTesting: string[] | undefined

export function setAllowedHostsForTesting(hosts: string[] | undefined): void {
	extraAllowedHostsForTesting = hosts
}

function readAdminAllowedHosts(): string[] {
	if (extraAllowedHostsForTesting) {
		return extraAllowedHostsForTesting
	}
	try {
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const vscode = require("vscode") as typeof import("vscode")
		const value = vscode.workspace.getConfiguration().get<unknown>(ALLOWED_HOSTS_SETTING)
		return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : []
	} catch {
		return []
	}
}

function normalizeHost(host: string): string {
	return host
		.trim()
		.toLowerCase()
		.replace(/^\[|\]$/g, "")
		.replace(/\.$/, "")
}

export function isLoopbackHost(hostname: string): boolean {
	const host = normalizeHost(hostname)
	return (
		host === "localhost" ||
		host.endsWith(".localhost") ||
		host === "::1" ||
		host === "0.0.0.0" ||
		/^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
		host === "::ffff:127.0.0.1" ||
		host === "::ffff:7f00:1"
	)
}

function hostMatches(host: string, pattern: string): boolean {
	const p = normalizeHost(pattern)
	if (!p) {
		return false
	}
	if (p.startsWith("*.")) {
		const suffix = p.slice(1) // ".example.com"
		return host.endsWith(suffix) && host.length > suffix.length
	}
	return host === p
}

/** The hosts currently allowed (for diagnostics and docs). */
export function getAllowedHosts(): string[] {
	const hosts: string[] = [...ENTERPRISE_IDENTITY_HOSTS, ...readAdminAllowedHosts()]
	try {
		hosts.unshift(new URL(getEnterpriseNetworkConfig().apimBaseUrl).hostname)
	} catch {
		// invalid APIM URL: nothing extra allowed
	}
	return hosts
}

export function isEgressAllowed(url: URL): boolean {
	if (url.protocol === "data:" || url.protocol === "blob:" || url.protocol === "file:") {
		return true
	}
	if (url.protocol !== "https:" && url.protocol !== "http:" && url.protocol !== "ws:" && url.protocol !== "wss:") {
		return false
	}
	const host = normalizeHost(url.hostname)
	if (isLoopbackHost(host)) {
		return true
	}
	if (host.endsWith(".invalid")) {
		return false
	}
	return getAllowedHosts().some((pattern) => hostMatches(host, pattern))
}

function toUrl(input: unknown): URL | undefined {
	try {
		if (input instanceof URL) {
			return input
		}
		if (typeof input === "string") {
			return new URL(input)
		}
		if (input && typeof input === "object" && "url" in input && typeof (input as { url: unknown }).url === "string") {
			return new URL((input as { url: string }).url)
		}
	} catch {
		return undefined
	}
	return undefined
}

/** Throw `EgressBlockedError` unless the destination is allowed. */
export function assertEgressAllowed(input: unknown): void {
	const url = toUrl(input)
	if (!url) {
		// Relative or unparsable URLs cannot leave the process via fetch.
		return
	}
	if (!isEgressAllowed(url)) {
		const destination = `${url.protocol}//${url.host}`
		for (const listener of blockedListeners) {
			try {
				listener(destination)
			} catch {
				// ignore listener failures
			}
		}
		throw new EgressBlockedError(destination)
	}
}

type FetchLike = typeof globalThis.fetch

/** Wrap a fetch implementation with the egress allowlist. */
export function guardFetch(base: FetchLike): FetchLike {
	const guarded = ((input: Parameters<FetchLike>[0], init?: Parameters<FetchLike>[1]) => {
		try {
			assertEgressAllowed(input)
		} catch (error) {
			return Promise.reject(error)
		}
		return base(input, init)
	}) as FetchLike & { preconnect?: unknown }
	const preconnect = (base as FetchLike & { preconnect?: unknown }).preconnect
	guarded.preconnect = typeof preconnect === "function" ? preconnect.bind(base) : () => undefined
	return guarded
}

/** Guarded global fetch, resolved lazily so test mocks of globalThis.fetch still apply. */
export const guardedFetch: FetchLike = guardFetch(((input, init) => globalThis.fetch(input, init)) as FetchLike)

interface AxiosLike {
	interceptors: { request: { use: (onFulfilled: (config: any) => any) => number } }
	getUri?: (config: any) => string
}

let axiosGuardInstalled = false

/** Refuse axios requests (default instance) to non-allowed hosts. */
export function installAxiosEgressGuard(axios: AxiosLike): void {
	if (axiosGuardInstalled) {
		return
	}
	axiosGuardInstalled = true
	axios.interceptors.request.use((config: { url?: string; baseURL?: string }) => {
		let target = config.url
		try {
			target = axios.getUri ? axios.getUri(config) : new URL(config.url ?? "", config.baseURL).toString()
		} catch {
			// fall through with the raw url
		}
		assertEgressAllowed(target)
		return config
	})
}

/** Exposed for docs/tests: the settings key admins use for extra hosts. */
export const ENTERPRISE_EGRESS_SETTING_KEYS = { allowedHosts: ALLOWED_HOSTS_SETTING, ...ENTERPRISE_SETTING_KEYS }
