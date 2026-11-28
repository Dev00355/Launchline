import { Empty, EmptyRequest } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from ".."

/** Enterprise build: OpenAI Codex (ChatGPT subscription) sign-in is removed. */
export async function openAiCodexSignIn(_controller: Controller, _: EmptyRequest): Promise<Empty> {
	throw new FeatureDisabledError("OpenAI Codex sign-in")
}
