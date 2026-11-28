import { ENTERPRISE_BRAND } from "@shared/enterprise/config"

/** Error for features removed from the enterprise build (external sign-in, cloud, marketplaces). */
export class FeatureDisabledError extends Error {
	constructor(feature: string) {
		super(
			`${feature} is not available in ${ENTERPRISE_BRAND.productName}. ` +
				"This build only uses the company Azure AI gateway with Microsoft Entra ID.",
		)
		this.name = "FeatureDisabledError"
	}
}
