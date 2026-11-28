import type { ProviderConfig } from "../providers/config";
import type { ModelInfo } from "./types";

/**
 * Enterprise build: remote transcription-model discovery (Vercel AI Gateway)
 * is removed. No transcription models are ever offered.
 */
export async function fetchVercelTranscriptionModels(
	_config: ProviderConfig,
): Promise<Record<string, ModelInfo>> {
	return {};
}
