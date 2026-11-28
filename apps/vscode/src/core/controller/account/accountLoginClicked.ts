import { EmptyRequest, String } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from "../index"

/** Enterprise build: Cline account sign-in (app.cline.bot) is removed. */
export async function accountLoginClicked(_controller: Controller, _: EmptyRequest): Promise<String> {
	throw new FeatureDisabledError("Cline account sign-in")
}
