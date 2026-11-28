import { ENTERPRISE_BRAND } from "@shared/enterprise/config"
import * as vscode from "vscode"
import { Logger } from "@/shared/services/Logger"
import { getAllowedHosts, onEgressBlocked } from "@/enterprise/egress-guard"
import { getEntraAccessToken, invalidateEntraTokenCache, signInWithMicrosoftInteractive } from "@/enterprise/entra-auth"
import { getEnterpriseNetworkConfig } from "@/enterprise/settings"

/**
 * Commands specific to the enterprise build:
 *  - "<Product>: Sign in with Microsoft" for developers without the Azure CLI;
 *  - "<Product>: Show Network Diagnostics" to verify the gateway, the Entra ID
 *    token and the egress allowlist (useful during the proxy acceptance test).
 */
export function registerEnterpriseCommands(commands: {
	SignInWithMicrosoft: string
	ShowNetworkDiagnostics: string
}): vscode.Disposable[] {
	const unsubscribe = onEgressBlocked((destination) => {
		Logger.warn(`[EgressGuard] Blocked outbound request to ${destination}`)
	})

	return [
		{ dispose: unsubscribe },
		vscode.commands.registerCommand(commands.SignInWithMicrosoft, async () => {
			try {
				const ok = await signInWithMicrosoftInteractive()
				if (ok) {
					await getEntraAccessToken()
					vscode.window.showInformationMessage(`${ENTERPRISE_BRAND.productName}: signed in with Microsoft Entra ID.`)
				}
			} catch (error) {
				vscode.window.showErrorMessage(
					`${ENTERPRISE_BRAND.productName}: Microsoft sign-in failed. ${error instanceof Error ? error.message : String(error)}`,
				)
			}
		}),
		vscode.commands.registerCommand(commands.ShowNetworkDiagnostics, async () => {
			const config = getEnterpriseNetworkConfig()
			let tokenStatus: string
			try {
				invalidateEntraTokenCache()
				await getEntraAccessToken()
				tokenStatus = "OK (token acquired)"
			} catch (error) {
				tokenStatus = `FAILED — ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`
			}
			const lines = [
				`${ENTERPRISE_BRAND.productName} network diagnostics`,
				`APIM base URL:      ${config.apimBaseUrl}`,
				`Endpoint style:     ${config.endpointStyle}`,
				`api-version:        ${config.apiVersion ?? "(none)"}`,
				`Entra ID scope:     ${config.entraScope}`,
				`Entra ID tenant:    ${config.entraTenantId ?? "(default)"}`,
				`Subscription key:   ${config.subscriptionKey ? `configured (${config.subscriptionKeyHeader})` : "not configured"}`,
				`Entra ID token:     ${tokenStatus}`,
				`Allowed hosts:      ${getAllowedHosts().join(", ")} (+ loopback)`,
			]
			Logger.info(lines.join("\n"))
			const doc = await vscode.workspace.openTextDocument({ content: lines.join("\n"), language: "text" })
			await vscode.window.showTextDocument(doc, { preview: true })
		}),
	]
}
