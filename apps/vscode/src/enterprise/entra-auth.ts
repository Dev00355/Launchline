import type { AccessToken, TokenCredential } from "@azure/identity"
import { ENTERPRISE_BRAND } from "@shared/enterprise/config"
import { Logger } from "@/shared/services/Logger"
import { getEnterpriseNetworkConfig } from "./settings"

/** Refresh tokens this long before they expire. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000

export const ENTRA_SIGN_IN_COMMAND = `${ENTERPRISE_BRAND.commandPrefix}.signInWithMicrosoft`

/**
 * Raised when no Microsoft Entra ID token could be obtained. The message is
 * shown verbatim in the chat UI, so it tells the developer exactly what to do.
 */
export class EntraAuthError extends Error {
	constructor(detail?: string) {
		super(
			[
				`${ENTERPRISE_BRAND.productName} could not get a Microsoft Entra ID token for the company AI gateway.`,
				"Sign in using one of these options, then retry:",
				"  1. Run `az login` in a terminal (Azure CLI), or",
				`  2. Run the command "${ENTERPRISE_BRAND.productName}: Sign in with Microsoft" from the Command Palette.`,
				`If the problem persists, contact ${ENTERPRISE_BRAND.supportContact}.`,
				detail ? `Details: ${detail}` : undefined,
			]
				.filter(Boolean)
				.join("\n"),
		)
		this.name = "EntraAuthError"
	}
}

interface CachedToken {
	token: string
	expiresOnTimestamp: number
}

const tokenCache = new Map<string, CachedToken>()
const inFlight = new Map<string, Promise<string>>()
let azureCredential: { tenantId: string | undefined; credential: TokenCredential } | undefined
let credentialOverridden = false

/** Test hook: inject a credential (e.g. a fake) and clear the cache. */
export function setEntraCredentialForTesting(credential: TokenCredential | undefined): void {
	azureCredential = credential ? { tenantId: undefined, credential } : undefined
	credentialOverridden = credential !== undefined
	tokenCache.clear()
	inFlight.clear()
}

async function getAzureCredential(tenantId: string | undefined): Promise<TokenCredential> {
	if (azureCredential && (credentialOverridden || azureCredential.tenantId === tenantId)) {
		return azureCredential.credential
	}
	// DefaultAzureCredential silently tries, in order: environment variables,
	// workload identity, managed identity, Azure CLI (`az login`), Azure
	// Developer CLI and Azure PowerShell.
	const { DefaultAzureCredential } = await import("@azure/identity")
	const credential = new DefaultAzureCredential(tenantId ? { tenantId } : undefined)
	azureCredential = { tenantId, credential }
	return credential
}

function vscodeScopes(scope: string, tenantId: string | undefined): string[] {
	return tenantId ? [scope, `VSCODE_TENANT:${tenantId}`] : [scope]
}

function tryLoadVsCode(): typeof import("vscode") | undefined {
	try {
		// eslint-disable-next-line @typescript-eslint/no-require-imports
		return require("vscode") as typeof import("vscode")
	} catch {
		return undefined
	}
}

/** Silent token from VS Code's built-in Microsoft account provider, if signed in. */
async function getVsCodeMicrosoftToken(scope: string, tenantId: string | undefined): Promise<AccessToken | undefined> {
	const vscode = tryLoadVsCode()
	if (!vscode?.authentication) {
		return undefined
	}
	const session = await vscode.authentication.getSession("microsoft", vscodeScopes(scope, tenantId), { silent: true })
	if (!session?.accessToken) {
		return undefined
	}
	// VS Code refreshes sessions itself; re-check it every few minutes.
	return { token: session.accessToken, expiresOnTimestamp: Date.now() + REFRESH_MARGIN_MS * 2 }
}

async function acquireToken(scope: string, tenantId: string | undefined): Promise<string> {
	const failures: string[] = []
	try {
		const credential = await getAzureCredential(tenantId)
		const token = await credential.getToken(scope)
		if (token?.token) {
			tokenCache.set(scope, { token: token.token, expiresOnTimestamp: token.expiresOnTimestamp })
			return token.token
		}
	} catch (error) {
		failures.push(error instanceof Error ? error.message.split("\n")[0] : String(error))
	}
	try {
		const token = await getVsCodeMicrosoftToken(scope, tenantId)
		if (token) {
			tokenCache.set(scope, token)
			return token.token
		}
	} catch (error) {
		failures.push(error instanceof Error ? error.message : String(error))
	}
	Logger.warn(`[EntraAuth] Token acquisition failed for scope ${scope}: ${failures.join(" | ")}`)
	throw new EntraAuthError(failures[0])
}

/**
 * Get a bearer token for the APIM audience. Tokens are cached until shortly
 * before expiry and concurrent callers share one acquisition.
 */
export async function getEntraAccessToken(): Promise<string> {
	const { entraScope, entraTenantId } = getEnterpriseNetworkConfig()
	const cached = tokenCache.get(entraScope)
	if (cached && cached.expiresOnTimestamp - REFRESH_MARGIN_MS > Date.now()) {
		return cached.token
	}
	const pending = inFlight.get(entraScope)
	if (pending) {
		return pending
	}
	const acquisition = acquireToken(entraScope, entraTenantId).finally(() => inFlight.delete(entraScope))
	inFlight.set(entraScope, acquisition)
	return acquisition
}

/** Drop cached tokens (after a 401, or when the developer signs in again). */
export function invalidateEntraTokenCache(): void {
	tokenCache.clear()
}

/**
 * Interactive sign-in through VS Code's Microsoft account provider. Used by the
 * "Sign in with Microsoft" command for developers without the Azure CLI.
 */
export async function signInWithMicrosoftInteractive(): Promise<boolean> {
	const vscode = tryLoadVsCode()
	if (!vscode) {
		return false
	}
	const { entraScope, entraTenantId } = getEnterpriseNetworkConfig()
	const session = await vscode.authentication.getSession("microsoft", vscodeScopes(entraScope, entraTenantId), {
		createIfNone: true,
	})
	invalidateEntraTokenCache()
	return Boolean(session?.accessToken)
}
