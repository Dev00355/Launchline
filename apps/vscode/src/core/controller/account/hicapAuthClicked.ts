import { Empty, EmptyRequest } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from ".."

/** Enterprise build: Hicap sign-in is removed. */
export async function hicapAuthClicked(_: Controller, __: EmptyRequest): Promise<Empty> {
	throw new FeatureDisabledError("Hicap sign-in")
}
