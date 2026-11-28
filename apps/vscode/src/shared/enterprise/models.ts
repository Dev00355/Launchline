import type { ApiConfiguration, OpenAiCompatibleModelInfo } from "../api"
import type { Mode } from "../storage/types"
import {
	APPROVED_MODELS,
	type ApprovedModel,
	DEFAULT_APPROVED_MODEL_ID,
	ENTERPRISE_API_PROVIDER,
	ENTRA_ID_API_KEY_PLACEHOLDER,
	findApprovedModel,
} from "./config"

/** Convert an approved catalog entry into the extension's model-info shape. */
export function toOpenAiCompatibleModelInfo(model: ApprovedModel): OpenAiCompatibleModelInfo {
	return {
		name: model.name,
		description: model.description,
		contextWindow: model.contextWindow,
		maxTokens: model.maxOutputTokens,
		supportsImages: model.supportsImages,
		supportsPromptCache: false,
		supportsReasoning: model.supportsReasoningEffort,
		supportsReasoningEffort: model.supportsReasoningEffort,
		supportsTools: model.supportsTools,
		supportsStreaming: true,
		systemRole: model.systemRole,
		temperature: model.temperature,
		// Billing is handled centrally by the company; no per-token prices shown.
		inputPrice: 0,
		outputPrice: 0,
		capabilities: approvedModelCapabilities(model),
	}
}

/** SDK capability list (`@launchline/shared` ModelCapability values) for a model. */
export function approvedModelCapabilities(model: ApprovedModel): string[] {
	const capabilities = ["streaming"]
	if (model.supportsTools) capabilities.push("tools")
	if (model.supportsImages) capabilities.push("images")
	if (model.supportsReasoningEffort) capabilities.push("reasoning", "reasoning-effort")
	if (model.temperature !== undefined) capabilities.push("temperature")
	return capabilities
}

/** The approved model for a mode, falling back to the default deployment. */
export function resolveApprovedModel(config: ApiConfiguration | undefined, mode: Mode): ApprovedModel {
	const selected = mode === "plan" ? config?.planModeOpenAiModelId : config?.actModeOpenAiModelId
	return findApprovedModel(selected) ?? findApprovedModel(DEFAULT_APPROVED_MODEL_ID) ?? APPROVED_MODELS[0]
}

/**
 * Overlay the locked enterprise provider on any stored API configuration.
 *
 * Whatever was persisted (older state, remote config, a tampered settings
 * file), the effective configuration always uses the OpenAI-compatible
 * provider pointed at the APIM gateway with Microsoft Entra ID authentication
 * and an approved model.
 */
export function applyEnterpriseApiConfiguration(
	config: ApiConfiguration,
	network: { apimBaseUrl: string; apiVersion?: string },
): ApiConfiguration {
	const plan = resolveApprovedModel(config, "plan")
	const act = resolveApprovedModel(config, "act")
	return {
		...config,
		planModeApiProvider: ENTERPRISE_API_PROVIDER,
		actModeApiProvider: ENTERPRISE_API_PROVIDER,
		openAiBaseUrl: network.apimBaseUrl,
		openAiApiKey: ENTRA_ID_API_KEY_PLACEHOLDER,
		openAiHeaders: {},
		azureIdentity: true,
		azureApiVersion: network.apiVersion,
		planModeOpenAiModelId: plan.id,
		actModeOpenAiModelId: act.id,
		planModeOpenAiModelInfo: toOpenAiCompatibleModelInfo(plan),
		actModeOpenAiModelInfo: toOpenAiCompatibleModelInfo(act),
		planModeReasoningEffort: plan.supportsReasoningEffort ? config.planModeReasoningEffort : undefined,
		actModeReasoningEffort: act.supportsReasoningEffort ? config.actModeReasoningEffort : undefined,
	}
}
