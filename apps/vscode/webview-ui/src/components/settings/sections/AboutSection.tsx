import { ENTERPRISE_BRAND } from "@shared/enterprise/config"
import { EmptyRequest } from "@shared/proto/cline/common"
import { VSCodeLink } from "@vscode/webview-ui-toolkit/react"
import { PLATFORM_CONFIG } from "@/config/platform.config"
import { FileServiceClient } from "@/services/grpc-client"
import Section from "../Section"

interface AboutSectionProps {
	version: string
	extensionVariant?: "legacy" | "next"
	renderSectionHeader: (tabId: string) => JSX.Element | null
}

const VARIANT_LABELS: Record<"legacy" | "next", string> = {
	legacy: "Legacy",
	next: "Next",
}

const AboutSection = ({ version, extensionVariant, renderSectionHeader }: AboutSectionProps) => {
	return (
		<div>
			{renderSectionHeader("about")}
			<Section>
				<div className="flex px-4 flex-col gap-2">
					<h2 className="text-lg font-semibold">
						{ENTERPRISE_BRAND.productName} v{version}
						{extensionVariant && (
							<span className="ml-2 text-sm font-normal text-description">
								({VARIANT_LABELS[extensionVariant]})
							</span>
						)}
					</h2>
					<p>
						Internal AI coding assistant. {ENTERPRISE_BRAND.productName} handles software development tasks step-by-step:
						it creates and edits files, explores large projects and runs terminal commands after you grant permission.
						All model traffic goes only to the company Azure AI gateway (Azure API Management + Azure AI Foundry),
						authenticated with your Microsoft Entra ID account.
					</p>

					<h3 className="text-md font-semibold">Support</h3>
					<p>Contact {ENTERPRISE_BRAND.supportContact}.</p>

					<h3 className="text-md font-semibold">Legal</h3>
					<p>
						Based on the open-source Cline project (Apache License 2.0). See the LICENSE and NOTICE files shipped
						with the extension.
					</p>

					<h3 className="text-md font-semibold">Resources</h3>
					<p>
						{PLATFORM_CONFIG.supportsThirdPartyNotices && (
							<>
								<VSCodeLink
									href="#"
									onClick={(e) => {
										e.preventDefault()
										FileServiceClient.openThirdPartyNotices(EmptyRequest.create()).catch(console.error)
									}}>
									Third-Party Notices
								</VSCodeLink>
							</>
						)}
					</p>
				</div>
			</Section>
		</div>
	)
}

export default AboutSection
