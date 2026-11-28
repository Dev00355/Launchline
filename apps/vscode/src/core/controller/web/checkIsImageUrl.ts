import { StringRequest } from "@shared/proto/cline/common"
import { IsImageUrl } from "@shared/proto/cline/web"
import { Controller } from "../index"

/**
 * Enterprise build: remote image detection is disabled (it would issue HEAD
 * requests to arbitrary third-party URLs mentioned in chat).
 */
export async function checkIsImageUrl(_: Controller, request: StringRequest): Promise<IsImageUrl> {
	return IsImageUrl.create({ isImage: false, url: request.value || "" })
}
