import { SapAiCoreModelsRequest, SapAiCoreModelsResponse } from "@/shared/proto/cline/models"
import { Controller } from ".."

/** Enterprise build: SAP AI Core model discovery is removed (only the approved APIM models exist). */
export async function getSapAiCoreModels(
	_controller: Controller,
	_request: SapAiCoreModelsRequest,
): Promise<SapAiCoreModelsResponse> {
	return SapAiCoreModelsResponse.create({ deployments: [], orchestrationAvailable: false })
}
