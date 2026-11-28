import { StringArray } from "@shared/proto/cline/common"
import { APPROVED_MODELS } from "@shared/enterprise/config"
import { OpenAiModelsRequest } from "@shared/proto/cline/models"
import { Controller } from ".."

/**
 * Enterprise build: the model list is the approved Azure AI Foundry catalog.
 * The gateway's `/models` endpoint is not queried (APIM usually does not
 * expose it, and the approved list is the policy source of truth).
 */
export async function refreshOpenAiModels(_controller: Controller, _request: OpenAiModelsRequest): Promise<StringArray> {
	return StringArray.create({ values: APPROVED_MODELS.map((model) => model.id) })
}
