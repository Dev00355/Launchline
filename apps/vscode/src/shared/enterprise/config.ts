/**
 * ============================================================================
 *  ENTERPRISE CONFIGURATION — single source of truth for company values
 * ============================================================================
 *
 * Every environment-specific value of the internal build lives in this file.
 * It is imported by both the extension host and the webview, so it must stay
 * free of Node/VS Code imports.
 *
 * Values marked `TODO(enterprise)` are placeholders that must be filled in
 * before an internal release (see docs/enterprise/README.md, "Open
 * configuration questions"). Administrators can also override the network
 * values at runtime, without rebuilding, through the machine-scoped VS Code
 * settings listed in `ENTERPRISE_SETTING_KEYS` (e.g. pushed by Intune/MDM).
 * Machine scope means a repository's `.vscode/settings.json` can NOT redirect
 * traffic or tokens to another host.
 */

// ---------------------------------------------------------------------------
// Branding
// ---------------------------------------------------------------------------

export const ENTERPRISE_BRAND = {
	/** User-facing product name. TODO(enterprise): confirm final product name. */
	productName: "Launchline",
	/** Prefix of commands / configuration keys / context keys (`<prefix>.*`). */
	commandPrefix: "launchline",
	/** Team or portal developers contact for help. TODO(enterprise) */
	supportContact: "your internal developer-platform team",
} as const

/**
 * Global data directory (`~/<dir>`) and Documents folder used instead of
 * upstream's `~/.cline` and `~/Documents/Cline`, so this extension never shares
 * tasks, settings or credentials with an upstream Cline install. Must match
 * `ENTERPRISE_HOME_DIR_NAME` in sdk/packages/shared/src/storage/paths.ts.
 */
export const ENTERPRISE_HOME_DIR_NAME = ".launchline"
export const ENTERPRISE_DOCUMENTS_DIR_NAME = "Launchline"

/**
 * Workspace rules folder and ignore file. The branded names are where new
 * rules, workflows and hooks are created; the upstream `.clinerules/` folder
 * and `.clineignore` file keep working as fallbacks. When both folders exist
 * they are both loaded, and a branded rule overrides a legacy rule with the
 * same name. Must match `ENTERPRISE_RULES_DIR_NAME` in
 * sdk/packages/shared/src/storage/paths.ts.
 */
export const ENTERPRISE_RULES_DIR_NAME = ".launchlinerules"
export const LEGACY_RULES_DIR_NAME = ".clinerules"
/** Discovery order: legacy first, branded last (later entries win on name clashes). */
export const WORKSPACE_RULES_DIR_NAMES = [LEGACY_RULES_DIR_NAME, ENTERPRISE_RULES_DIR_NAME] as const
export const ENTERPRISE_IGNORE_FILE_NAME = ".launchlineignore"
export const LEGACY_IGNORE_FILE_NAME = ".clineignore"

/**
 * Base URL for "learn more" documentation links in the UI. Defaults to the
 * upstream (Apache-2.0) Cline docs, which describe the same features.
 * TODO(enterprise): point at an internal documentation mirror.
 */
export const ENTERPRISE_DOCS_BASE_URL = "https://docs.cline.bot"

/** VS Code walkthrough id contributed in package.json. */
export const ENTERPRISE_WALKTHROUGH_ID = "LaunchlineWalkthrough"

// ---------------------------------------------------------------------------
// Azure API Management (fronting Azure AI Foundry)
// ---------------------------------------------------------------------------

/**
 * How request paths are built on top of the APIM base URL.
 *
 * - `openai-v1`: OpenAI-compatible surface (`{baseUrl}/chat/completions`, the
 *   model / deployment name travels in the JSON body). Matches the Azure AI
 *   Foundry / Azure OpenAI "v1" API and most APIM AI-gateway policies.
 * - `azure-deployments`: classic Azure OpenAI routing
 *   (`{baseUrl}/deployments/{deployment}/chat/completions?api-version=...`).
 *   Use this when the APIM API was imported from the Azure OpenAI spec.
 */
export type ApimEndpointStyle = "openai-v1" | "azure-deployments"

export interface EnterpriseNetworkConfig {
	/** APIM gateway base URL. All LLM traffic goes here and nowhere else. */
	apimBaseUrl: string
	/** Value of the `api-version` query parameter, if APIM policies require one. */
	apiVersion?: string
	endpointStyle: ApimEndpointStyle
	/** OAuth scope requested from Microsoft Entra ID for the APIM audience. */
	entraScope: string
	/** Optional Entra tenant id to pin token acquisition to the company tenant. */
	entraTenantId?: string
	/** Header used for the APIM subscription key when dual auth is enabled. */
	subscriptionKeyHeader: string
	/**
	 * APIM subscription key. Never hard-code it here: inject it at build time
	 * (`LAUNCHLINE_APIM_SUBSCRIPTION_KEY`) or let admins push it as a machine
	 * setting. Leave empty when APIM only validates the Entra ID token.
	 */
	subscriptionKey?: string
	/** Extra static routing headers required by APIM policies. */
	extraHeaders: Record<string, string>
	/** Per-request timeout for model calls (ms). */
	requestTimeoutMs: number
}

export const ENTERPRISE_NETWORK_DEFAULTS: EnterpriseNetworkConfig = {
	// TODO(enterprise): exact APIM base URL, e.g. https://<apim-name>.azure-api.net/openai/v1
	apimBaseUrl: "https://contoso-ai-gateway.azure-api.net/openai/v1",
	// TODO(enterprise): required api-version (leave undefined if APIM does not require it)
	apiVersion: undefined,
	// TODO(enterprise): "openai-v1" or "azure-deployments"
	endpointStyle: "openai-v1",
	// TODO(enterprise): default Cognitive Services audience, or api://<APIM_APP_ID>/.default
	entraScope: "https://cognitiveservices.azure.com/.default",
	// TODO(enterprise): company tenant id (optional, recommended)
	entraTenantId: undefined,
	subscriptionKeyHeader: "Ocp-Apim-Subscription-Key",
	subscriptionKey: undefined,
	extraHeaders: {},
	requestTimeoutMs: 10 * 60 * 1000,
}

/**
 * Hosts the extension may contact in addition to the APIM gateway (used for
 * documentation and for the egress audit). Microsoft Entra ID token endpoints
 * are reached by `@azure/identity` / VS Code's Microsoft auth provider.
 */
export const ENTERPRISE_IDENTITY_HOSTS = ["login.microsoftonline.com", "login.windows.net"] as const

/** Machine-scoped VS Code settings that override the defaults above. */
export const ENTERPRISE_SETTING_KEYS = {
	apimBaseUrl: `${ENTERPRISE_BRAND.commandPrefix}.apim.baseUrl`,
	apiVersion: `${ENTERPRISE_BRAND.commandPrefix}.apim.apiVersion`,
	endpointStyle: `${ENTERPRISE_BRAND.commandPrefix}.apim.endpointStyle`,
	subscriptionKey: `${ENTERPRISE_BRAND.commandPrefix}.apim.subscriptionKey`,
	extraHeaders: `${ENTERPRISE_BRAND.commandPrefix}.apim.headers`,
	entraScope: `${ENTERPRISE_BRAND.commandPrefix}.entra.scope`,
	entraTenantId: `${ENTERPRISE_BRAND.commandPrefix}.entra.tenantId`,
} as const

// ---------------------------------------------------------------------------
// Approved Azure AI Foundry model catalog
// ---------------------------------------------------------------------------

export interface ApprovedModel {
	/** APIM / Foundry deployment name sent as `model` (or used in the deployment path). */
	id: string
	/** Display name in the model selector. */
	name: string
	description?: string
	contextWindow: number
	maxOutputTokens: number
	supportsTools: boolean
	supportsImages: boolean
	/** Model accepts `reasoning_effort` (o-series, gpt-5 family). */
	supportsReasoningEffort: boolean
	/** Role used for the system prompt (`developer` for o-series reasoning models). */
	systemRole?: "system" | "developer"
	/** Sampling temperature; omit for reasoning models that reject it. */
	temperature?: number
}

/**
 * TODO(enterprise): replace with the deployments actually published behind APIM.
 * The ids must match the Azure AI Foundry deployment names exactly.
 */
export const APPROVED_MODELS: readonly ApprovedModel[] = [
	{
		id: "gpt-4.1",
		name: "GPT-4.1",
		description: "General-purpose coding model (Azure AI Foundry)",
		contextWindow: 1_047_576,
		maxOutputTokens: 32_768,
		supportsTools: true,
		supportsImages: true,
		supportsReasoningEffort: false,
		systemRole: "system",
		temperature: 0,
	},
	{
		id: "gpt-4o",
		name: "GPT-4o",
		description: "Fast multimodal model (Azure AI Foundry)",
		contextWindow: 128_000,
		maxOutputTokens: 16_384,
		supportsTools: true,
		supportsImages: true,
		supportsReasoningEffort: false,
		systemRole: "system",
		temperature: 0,
	},
	{
		id: "o4-mini",
		name: "o4-mini",
		description: "Reasoning model for planning and complex changes (Azure AI Foundry)",
		contextWindow: 200_000,
		maxOutputTokens: 100_000,
		supportsTools: true,
		supportsImages: true,
		supportsReasoningEffort: true,
		systemRole: "developer",
	},
]

/**
 * Whether the UI shows per-task / per-request dollar costs. Off by default:
 * usage is billed centrally through the gateway and the approved models carry
 * no per-token prices, so the figures would always read $0.00.
 */
export const ENTERPRISE_SHOW_USAGE_COSTS = false

/** Model selected for both Plan and Act mode until the developer picks another. */
export const DEFAULT_APPROVED_MODEL_ID = APPROVED_MODELS[0].id

export function findApprovedModel(modelId: string | undefined): ApprovedModel | undefined {
	if (!modelId) {
		return undefined
	}
	return APPROVED_MODELS.find((model) => model.id === modelId)
}

/** Legacy extension provider id of the only provider in this build (OpenAI Compatible). */
export const ENTERPRISE_API_PROVIDER = "openai" as const

/** SDK provider id of the only provider in this build. */
export const ENTERPRISE_SDK_PROVIDER_ID = "openai-compatible" as const

/**
 * Placeholder API key. The real credential is a Microsoft Entra ID bearer token
 * injected per request by the APIM fetch wrapper; this value only satisfies
 * "has credentials" checks and is overwritten before any request leaves.
 */
export const ENTRA_ID_API_KEY_PLACEHOLDER = "entra-id"
