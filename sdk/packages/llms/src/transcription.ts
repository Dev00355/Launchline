// Enterprise build: hosted audio transcription (OpenAI Whisper, Vercel AI
// Gateway, ElevenLabs) has been removed. Voice input would otherwise send audio
// to third-party endpoints outside the corporate network boundary. The public
// API is preserved so callers compile, but every entry point fails closed.
import type {
	GatewayProviderMetadata,
	StreamingAudioTranscriptionSession,
} from "@launchline/shared";

export type { StreamingAudioTranscriptionSession } from "@launchline/shared";

import type { TranscriptionResult, transcribe } from "ai";
import type { ProviderConfig } from "./providers/config";

export const DEFAULT_TRANSCRIPTION_TIMEOUT_MS = 120_000;

const TRANSCRIPTION_DISABLED_MESSAGE =
	"Audio transcription is not available in this enterprise build.";

export interface AudioTranscriptionRequest {
	providerConfig: ProviderConfig;
	modelId: string;
	/** Encoded audio file; the format is detected from its bytes. */
	audio: Uint8Array;
	/** Provider options for AI SDK transports (Gateway and OpenAI-compatible). */
	providerOptions?: Parameters<typeof transcribe>[0]["providerOptions"];
	abortSignal?: AbortSignal;
	maxRetries?: number;
}

export interface AudioTranscriptionResult {
	text: string;
	language?: string;
	durationInSeconds?: number;
	segments?: TranscriptionResult["segments"];
	warnings?: TranscriptionResult["warnings"];
}

export interface StreamingAudioTranscriptionSessionRequest {
	providerConfig: ProviderConfig;
	modelId: string;
	expiresAfterSeconds?: number;
	abortSignal?: AbortSignal;
}

export interface AudioTranscriptionRoute {
	transport: NonNullable<GatewayProviderMetadata["transcriptionTransport"]>;
	baseUrl: string;
	endpoint: string;
}

export function resolveAudioTranscriptionRoute(
	_config: Pick<ProviderConfig, "providerId" | "routingProviderId" | "baseUrl">,
): AudioTranscriptionRoute {
	throw new Error(TRANSCRIPTION_DISABLED_MESSAGE);
}

export async function createStreamingAudioTranscriptionSession(
	_request: StreamingAudioTranscriptionSessionRequest,
): Promise<StreamingAudioTranscriptionSession> {
	throw new Error(TRANSCRIPTION_DISABLED_MESSAGE);
}

export async function transcribeAudio(
	_request: AudioTranscriptionRequest,
): Promise<AudioTranscriptionResult> {
	throw new Error(TRANSCRIPTION_DISABLED_MESSAGE);
}
