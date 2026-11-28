import { StringRequest } from "@shared/proto/cline/common"
import { OpenGraphData } from "@shared/proto/cline/web"
import { Controller } from ".."

/**
 * Enterprise build: link previews are disabled. Fetching Open Graph metadata
 * would contact arbitrary third-party sites mentioned in chat.
 */
export async function fetchOpenGraphData(_controller: Controller, _request: StringRequest): Promise<OpenGraphData> {
	return OpenGraphData.create({})
}
