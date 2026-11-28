import { Empty, EmptyRequest } from "@shared/proto/cline/common"
import { FeatureDisabledError } from "@/enterprise/disabled"
import { Controller } from ".."

/**
 * Enterprise build: installing the public Cline CLI (`npm install -g cline`)
 * is removed — it would download from the public npm registry and the CLI is
 * not part of the internal distribution.
 */
export async function installClineCli(_controller: Controller, _request: EmptyRequest): Promise<Empty> {
	throw new FeatureDisabledError("Installing the Cline CLI")
}
