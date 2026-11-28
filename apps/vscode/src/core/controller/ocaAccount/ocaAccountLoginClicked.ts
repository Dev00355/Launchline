import { EmptyRequest, String as ProtoString } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from "../index"

/** Enterprise build: Oracle Code Assist sign-in is removed. */
export async function ocaAccountLoginClicked(_controller: Controller, _: EmptyRequest): Promise<ProtoString> {
	throw new FeatureDisabledError("Oracle Code Assist sign-in")
}
