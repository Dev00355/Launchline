import { StringArray, type StringRequest } from "@shared/proto/cline/common"
import type { Controller } from ".."

/** Enterprise build: LM Studio model discovery is removed (only the approved APIM models exist). */
export async function getLmStudioModels(_controller: Controller, _request: StringRequest): Promise<StringArray> {
	return StringArray.create({ values: [] })
}
