import { StringArray, StringRequest } from "@shared/proto/cline/common"
import { Controller } from ".."

/** Enterprise build: Ollama model discovery is removed (only the approved APIM models exist). */
export async function getOllamaModels(_controller: Controller, _request: StringRequest): Promise<StringArray> {
	return StringArray.create({ values: [] })
}
