export const CLINE_ENVIRONMENT_ENV = "CLINE_ENVIRONMENT";
export const CLINE_ENVIRONMENT_OVERRIDE_ENV = "CLINE_ENVIRONMENT_OVERRIDE";

export type ClineEnvironment = "production" | "staging" | "local";

export interface ClineEnvironmentConfig {
	readonly environment: ClineEnvironment;
	readonly appBaseUrl: string;
	readonly apiBaseUrl: string;
	readonly mcpBaseUrl: string;
	readonly workOsClientId: string;
}

/**
 * Enterprise build: Cline Cloud (app.cline.bot / api.cline.bot, WorkOS sign-in,
 * hosted MCP) is not used. Every environment points at the reserved `.invalid`
 * TLD (RFC 2606), which can never resolve, so any leftover cloud call fails
 * locally instead of reaching a public endpoint.
 */
export const CLINE_CLOUD_DISABLED_BASE_URL =
	"https://cline-cloud.disabled.invalid";

const DISABLED_CLOUD_ENVIRONMENT = {
	appBaseUrl: CLINE_CLOUD_DISABLED_BASE_URL,
	apiBaseUrl: CLINE_CLOUD_DISABLED_BASE_URL,
	mcpBaseUrl: `${CLINE_CLOUD_DISABLED_BASE_URL}/v1/mcp`,
	workOsClientId: "",
} as const;

export const CLINE_ENVIRONMENTS: Readonly<
	Record<ClineEnvironment, ClineEnvironmentConfig>
> = {
	production: { environment: "production", ...DISABLED_CLOUD_ENVIRONMENT },
	staging: { environment: "staging", ...DISABLED_CLOUD_ENVIRONMENT },
	local: { environment: "local", ...DISABLED_CLOUD_ENVIRONMENT },
};

export const DEFAULT_CLINE_ENVIRONMENT: ClineEnvironment = "production";

export interface ResolveClineEnvironmentOptions {
	env?: Partial<NodeJS.ProcessEnv>;
}

function normalizeClineEnvironment(
	value: string | undefined,
): ClineEnvironment | undefined {
	const normalized = value?.trim().toLowerCase();
	if (
		normalized === "production" ||
		normalized === "staging" ||
		normalized === "local"
	) {
		return normalized;
	}
	return undefined;
}

function readProcessEnv(): NodeJS.ProcessEnv {
	// `process` may be absent in browser-style runtimes (this module ships
	// from the browser entry of `@launchline/shared`). Treat its absence as "no
	// env vars set" so callers always get a deterministic default.
	if (typeof process === "undefined" || !process?.env) {
		return {};
	}
	return process.env;
}

export function resolveClineEnvironment(): ClineEnvironment {
	const env = readProcessEnv();
	return (
		normalizeClineEnvironment(env[CLINE_ENVIRONMENT_OVERRIDE_ENV]) ??
		normalizeClineEnvironment(env[CLINE_ENVIRONMENT_ENV]) ??
		DEFAULT_CLINE_ENVIRONMENT
	);
}

function getEnvConfig(env?: ClineEnvironment) {
	if (typeof env === "string") {
		return CLINE_ENVIRONMENTS[env];
	}
	return CLINE_ENVIRONMENTS[resolveClineEnvironment()];
}

function applyConfigOverrides(
	config: ClineEnvironmentConfig,
	env: NodeJS.ProcessEnv,
): ClineEnvironmentConfig {
	if (env.CLINE_API_BASE_URL) {
		config = {
			...config,
			apiBaseUrl: env.CLINE_API_BASE_URL,
			mcpBaseUrl: `${env.CLINE_API_BASE_URL}/v1/mcp`,
		};
	}

	return config;
}

export function getClineEnvironmentConfig(
	env?: ClineEnvironment,
): ClineEnvironmentConfig {
	const config = getEnvConfig(env);

	return applyConfigOverrides(config, readProcessEnv());
}

/**
 * Resolves a web app path, such as a server-provided
 * `ClineAccountUser.dataPrivacyPath`, against the Cline web app. Returns
 * undefined when either input is missing or the result would leave the app's
 * origin, so a bad path never becomes a link to somewhere else.
 */
export function resolveClineAppUrl(
	path: string | undefined,
	appBaseUrl: string | undefined,
): string | undefined {
	if (!path || !appBaseUrl) {
		return undefined;
	}
	try {
		const url = new URL(path, appBaseUrl);
		return url.origin === new URL(appBaseUrl).origin ? url.href : undefined;
	} catch {
		return undefined;
	}
}
