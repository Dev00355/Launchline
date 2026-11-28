import { Empty, StringRequest } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from ".."

/** Enterprise build: Requesty sign-in is removed. */
export async function requestyAuthClicked(_: Controller, _req: StringRequest): Promise<Empty> {
	throw new FeatureDisabledError("Requesty sign-in")
}
