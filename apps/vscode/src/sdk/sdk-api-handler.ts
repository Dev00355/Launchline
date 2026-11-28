// Replaces classic src/core/api buildApiHandler (see origin/main).
//
// Builds an SDK ApiHandler (from `@launchline/llms`) directly from the extension's
// legacy ApiConfiguration. This is the single inference path: the main task
// loop runs through ClineCore (see cline-session-factory.ts), and standalone
// utility callers (commit message generation) use the handler
// returned here. Both share the same provider/model/key/baseUrl resolution so
// there is no second source of truth.

import { type ApiHandler, createHandler, type ProviderConfig } from "@launchline/llms"
import type { ApiConfiguration } from "@shared/api"
import { ENTERPRISE_API_PROVIDER } from "@shared/enterprise/config"
import { applyEnterpriseApiConfiguration } from "@shared/enterprise/models"
import type { Mode } from "@shared/storage/types"
import { reasoningEffortFromThinkingBudget } from "@shared/utils/reasoning-support"
import { getEnterpriseNetworkConfig } from "@/enterprise/settings"
import {
	type HostClientContext,
	resolveApiKey,
	resolveBaseUrl,
	resolveClineRequestClientContext,
	resolveModelId,
	resolveProviderFetch,
} from "./cline-session-factory"
import { toSdkProviderId } from "./model-catalog/sdk-provider-id"

export interface BuildApiHandlerOptions {
	/**
	 * Disable extended thinking/reasoning for this handler. Standalone utility
	 * calls (commit message generation) want fast, cheap,
	 * deterministic completions and don't benefit from reasoning. When true we
	 * send `thinking: false` and omit both effort and budget so providers like
	 * OpenRouter don't receive a reasoning config at all.
	 */
	disableReasoning?: boolean
	/**
	 * Host client identity used to build the Cline surface headers. Resolving it
	 * needs an async hostbridge round-trip, so callers that can await should use
	 * `buildApiHandlerWithHostContext`; when omitted we fall back to the
	 * extension's own identity.
	 */
	client?: Partial<HostClientContext>
}

/**
 * Build an SDK `ProviderConfig` from the extension's `ApiConfiguration` for the
 * given mode (plan/act).
 *
 * Reuses the same resolvers the session factory uses to map the legacy config
 * onto provider id, model id, API key, and base URL, then converts the provider
 * id to the SDK's spelling (e.g. `openai` → `openai-compatible`).
 *
 * Reasoning handling: the SDK gateway forwards `reasoningEffort` as
 * `reasoning.effort`. Effort is the only reasoning control the extension UI
 * exposes (matching the CLI); the SDK translates it into each provider's wire
 * format, including budget-token mapping where the provider requires one.
 * Legacy thinking budgets persisted by older versions are honored by mapping
 * them onto the effort scale when no explicit effort is stored.
 */
export function buildSdkProviderConfig(
	configuration: ApiConfiguration,
	mode: Mode,
	options?: BuildApiHandlerOptions,
): ProviderConfig {
	// Enterprise build: always the OpenAI-compatible provider on the APIM gateway,
	// whatever configuration object the caller passed in.
	configuration = applyEnterpriseApiConfiguration(configuration, getEnterpriseNetworkConfig())
	const providerId = ENTERPRISE_API_PROVIDER

	const apiKey = resolveApiKey(providerId, configuration)
	const modelId = resolveModelId(providerId, mode, configuration)
	const baseUrl = resolveBaseUrl(providerId, configuration)

	const reasoningEffort = mode === "plan" ? configuration.planModeReasoningEffort : configuration.actModeReasoningEffort
	const legacyThinkingBudgetTokens =
		mode === "plan" ? configuration.planModeThinkingBudgetTokens : configuration.actModeThinkingBudgetTokens

	const sdkProviderId = toSdkProviderId(providerId)
	// No Cline client-identity or user-stored headers: the APIM fetch adds the
	// Entra ID token and the company routing headers itself.
	const headers: Record<string, string> | undefined = undefined

	const base: ProviderConfig = {
		providerId: sdkProviderId,
		modelId: modelId ?? "",
		apiKey: apiKey ?? "",
		baseUrl,
		...(headers ? { headers } : {}),
		// APIM-only fetch: Entra ID bearer token, APIM headers, api-version,
		// and a hard refusal of any non-APIM URL.
		fetch: resolveProviderFetch(sdkProviderId, baseUrl),
		timeoutMs: getEnterpriseNetworkConfig().requestTimeoutMs,
	}

	if (options?.disableReasoning) {
		// Explicitly turn reasoning off; do not send effort or budget.
		return { ...base, thinking: false }
	}

	if (reasoningEffort === "low" || reasoningEffort === "medium" || reasoningEffort === "high" || reasoningEffort === "xhigh") {
		return { ...base, reasoningEffort }
	}
	// An explicit "none" wins over any stored legacy budget.
	if (reasoningEffort === "none") {
		return base
	}
	const budgetEffort = reasoningEffortFromThinkingBudget(legacyThinkingBudgetTokens)
	if (budgetEffort) {
		return { ...base, reasoningEffort: budgetEffort }
	}
	return base
}

/**
 * Build an SDK-backed `ApiHandler` from the extension's `ApiConfiguration`.
 *
 * This is the SDK replacement for the legacy per-provider handler factory. The
 * returned handler implements the same `createMessage`/`getModel` surface, so
 * existing callers continue to work unchanged.
 */
export function buildApiHandler(configuration: ApiConfiguration, mode: Mode, options?: BuildApiHandlerOptions): ApiHandler {
	const providerConfig = buildSdkProviderConfig(configuration, mode, options)
	const handler = createHandler(providerConfig)
	const getModel = handler.getModel.bind(handler)

	handler.getModel = () => {
		return {
			...getModel(),
			providerId: providerConfig.providerId,
		}
	}

	return handler
}

/**
 * Build an SDK-backed `ApiHandler` with the host's client identity resolved.
 *
 * Prefer this over `buildApiHandler` wherever the caller can await: resolving
 * the host identity takes a hostbridge round-trip, and without it the Cline
 * surface headers fall back to the extension's own identity.
 */
export async function buildApiHandlerWithHostContext(
	configuration: ApiConfiguration,
	mode: Mode,
	options?: BuildApiHandlerOptions,
): Promise<ApiHandler> {
	const client = options?.client ?? (await resolveClineRequestClientContext())
	return buildApiHandler(configuration, mode, { ...options, client })
}
