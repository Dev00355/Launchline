import { Environment, type EnvironmentConfig } from "./shared/config-types"

export { Environment }

/**
 * Enterprise build: Cline Cloud (app.cline.bot / api.cline.bot, hosted MCP,
 * account sign-in, remote config) is disabled. All "Cline endpoints" resolve to
 * the reserved `.invalid` TLD (RFC 2606), which never resolves in DNS, so any
 * leftover code path fails locally instead of contacting a public endpoint.
 */
export const CLINE_CLOUD_DISABLED_BASE_URL = "https://cline-cloud.disabled.invalid"

const DISABLED_ENVIRONMENT: EnvironmentConfig = {
	environment: Environment.selfHosted,
	appBaseUrl: CLINE_CLOUD_DISABLED_BASE_URL,
	apiBaseUrl: CLINE_CLOUD_DISABLED_BASE_URL,
	mcpBaseUrl: `${CLINE_CLOUD_DISABLED_BASE_URL}/v1/mcp`,
}

/** Kept for API compatibility with upstream callers. */
export class ClineConfigurationError extends Error {
	constructor(message: string) {
		super(message)
		this.name = "ClineConfigurationError"
	}
}

class ClineEndpoint {
	private static _instance: ClineEndpoint | null = null
	private static _initialized = false

	/**
	 * Initializes the singleton. Upstream read `endpoints.json` here to support
	 * on-premise Cline endpoints; the enterprise build has no Cline backend, so
	 * the file is intentionally ignored.
	 */
	public static async initialize(_extensionFsPath: string): Promise<void> {
		if (ClineEndpoint._initialized) {
			return
		}
		ClineEndpoint._instance = new ClineEndpoint()
		ClineEndpoint._initialized = true
	}

	public static isInitialized(): boolean {
		return ClineEndpoint._initialized
	}

	/** Always true: the enterprise build behaves like a fully self-hosted install. */
	public static isSelfHosted(): boolean {
		return true
	}

	/** Enterprise distributions never self-update from a public marketplace. */
	public static isBundledConfig(): boolean {
		return true
	}

	public static get instance(): ClineEndpoint {
		if (!ClineEndpoint._initialized || !ClineEndpoint._instance) {
			throw new Error("ClineEndpoint not initialized. Call ClineEndpoint.initialize() first.")
		}
		return ClineEndpoint._instance
	}

	public static get config(): EnvironmentConfig {
		return ClineEndpoint.instance.config()
	}

	public config(): EnvironmentConfig {
		return this.getEnvironment()
	}

	/** Environment switching is disabled in the enterprise build. */
	public setEnvironment(_env: string): void {
		throw new Error("Cannot change environment: Cline Cloud is disabled in this enterprise build.")
	}

	public getEnvironment(): EnvironmentConfig {
		return { ...DISABLED_ENVIRONMENT }
	}
}

/**
 * Accessors for the (disabled) Cline Cloud environment configuration.
 * IMPORTANT: ClineEndpoint.initialize() must be called before using ClineEnv.
 */
export const ClineEnv = {
	config: () => ClineEndpoint.config,
	setEnvironment: (env: string) => ClineEndpoint.instance.setEnvironment(env),
	getEnvironment: () => ClineEndpoint.instance.getEnvironment(),
}

export { ClineEndpoint }
