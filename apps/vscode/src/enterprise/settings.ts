import {
	type ApimEndpointStyle,
	ENTERPRISE_NETWORK_DEFAULTS,
	ENTERPRISE_SETTING_KEYS,
	type EnterpriseNetworkConfig,
} from "@shared/enterprise/config"

/**
 * Build-time injected APIM subscription key (see esbuild.mjs). Empty unless the
 * release pipeline sets `LAUNCHLINE_APIM_SUBSCRIPTION_KEY`.
 */
const BUILD_TIME_SUBSCRIPTION_KEY = process.env.LAUNCHLINE_APIM_SUBSCRIPTION_KEY

type ConfigurationReader = { get<T>(section: string): T | undefined }

function loadVsCodeConfiguration(): ConfigurationReader | undefined {
	try {
		// Lazy so the module also loads in unit tests and non-VS Code hosts.
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		const vscode = require("vscode") as typeof import("vscode")
		return vscode.workspace.getConfiguration()
	} catch {
		return undefined
	}
}

function nonEmptyString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined
}

function stringRecord(value: unknown): Record<string, string> | undefined {
	if (!value || typeof value !== "object" || Array.isArray(value)) {
		return undefined
	}
	const entries = Object.entries(value as Record<string, unknown>).filter(
		(entry): entry is [string, string] => typeof entry[1] === "string",
	)
	return Object.fromEntries(entries)
}

function endpointStyle(value: unknown): ApimEndpointStyle | undefined {
	return value === "openai-v1" || value === "azure-deployments" ? value : undefined
}

let testOverride: Partial<EnterpriseNetworkConfig> | undefined

/** Test hook: replace the effective configuration. */
export function setEnterpriseNetworkConfigForTesting(override: Partial<EnterpriseNetworkConfig> | undefined): void {
	testOverride = override
}

/**
 * Effective network configuration: compiled defaults, overridden by
 * machine-scoped VS Code settings (contributed in package.json with
 * `"scope": "machine"`, so workspace settings cannot change them).
 */
export function getEnterpriseNetworkConfig(): EnterpriseNetworkConfig {
	const config = loadVsCodeConfiguration()
	const read = <T>(key: string): T | undefined => {
		try {
			return config?.get<T>(key)
		} catch {
			return undefined
		}
	}

	const effective: EnterpriseNetworkConfig = {
		...ENTERPRISE_NETWORK_DEFAULTS,
		apimBaseUrl: nonEmptyString(read(ENTERPRISE_SETTING_KEYS.apimBaseUrl)) ?? ENTERPRISE_NETWORK_DEFAULTS.apimBaseUrl,
		apiVersion: nonEmptyString(read(ENTERPRISE_SETTING_KEYS.apiVersion)) ?? ENTERPRISE_NETWORK_DEFAULTS.apiVersion,
		endpointStyle: endpointStyle(read(ENTERPRISE_SETTING_KEYS.endpointStyle)) ?? ENTERPRISE_NETWORK_DEFAULTS.endpointStyle,
		entraScope: nonEmptyString(read(ENTERPRISE_SETTING_KEYS.entraScope)) ?? ENTERPRISE_NETWORK_DEFAULTS.entraScope,
		entraTenantId: nonEmptyString(read(ENTERPRISE_SETTING_KEYS.entraTenantId)) ?? ENTERPRISE_NETWORK_DEFAULTS.entraTenantId,
		subscriptionKey:
			nonEmptyString(read(ENTERPRISE_SETTING_KEYS.subscriptionKey)) ??
			nonEmptyString(BUILD_TIME_SUBSCRIPTION_KEY) ??
			ENTERPRISE_NETWORK_DEFAULTS.subscriptionKey,
		extraHeaders: {
			...ENTERPRISE_NETWORK_DEFAULTS.extraHeaders,
			...(stringRecord(read(ENTERPRISE_SETTING_KEYS.extraHeaders)) ?? {}),
		},
	}
	const merged = { ...effective, ...(testOverride ?? {}) }
	return { ...merged, apimBaseUrl: merged.apimBaseUrl.replace(/\/+$/, "") }
}
