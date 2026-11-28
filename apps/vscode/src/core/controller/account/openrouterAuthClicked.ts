import { Empty, EmptyRequest } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from ".."

/** Enterprise build: OpenRouter sign-in is removed. */
export async function openrouterAuthClicked(_: Controller, __: EmptyRequest): Promise<Empty> {
	throw new FeatureDisabledError("OpenRouter sign-in")
}
