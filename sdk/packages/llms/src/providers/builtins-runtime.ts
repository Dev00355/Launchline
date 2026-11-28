import type {
	GatewayProviderFactory,
	GatewayProviderRegistration,
} from "@launchline/shared";
import {
	BUILTIN_PROVIDER_MANIFESTS_BY_ID,
	BUILTIN_SPECS,
	type ProviderFamily,
} from "./builtins";

/**
 * The only built-in provider ids that may be instantiated in the enterprise
 * build. The host (VS Code extension) points this provider at the corporate
 * Azure API Management gateway.
 */
export const ENTERPRISE_ALLOWED_PROVIDER_IDS: ReadonlySet<string> = new Set([
	"openai-compatible",
]);

const FAMILY_FACTORY_PROMISES = new Map<
	ProviderFamily,
	Promise<GatewayProviderFactory>
>();

async function loadFamilyFactory(
	family: ProviderFamily,
): Promise<GatewayProviderFactory> {
	const cached = FAMILY_FACTORY_PROMISES.get(family);
	if (cached) {
		return cached;
	}

	const promise = (async () => {
		// Enterprise build: only the OpenAI-compatible family is compiled in.
		if (family === "openai-compatible") {
			const module = await import("./ai-sdk");
			return module.createOpenAICompatibleProvider;
		}
		const { ProviderDisabledError } = await import("./ai-sdk");
		throw new ProviderDisabledError(family);
	})();

	FAMILY_FACTORY_PROMISES.set(family, promise);
	return promise;
}

function resolveRuntimeFamily(
	spec: (typeof BUILTIN_SPECS)[number],
): ProviderFamily {
	if (
		spec.family === "openai" ||
		spec.protocol === "openai-responses" ||
		spec.client === "openai"
	) {
		return "openai";
	}
	return spec.family;
}

export const BUILTIN_PROVIDER_REGISTRATIONS: GatewayProviderRegistration[] =
	BUILTIN_SPECS.map((spec) => ({
		manifest: BUILTIN_PROVIDER_MANIFESTS_BY_ID[spec.id],
		defaults: {
			...spec.defaults,
			apiKeyEnv: spec.apiKeyEnv,
			baseUrl: spec.defaults?.baseUrl,
			// Surface the regional endpoint facts as a default option so the
			// registry can resolve a base URL from a caller-selected
			// `options.apiLine` (see GatewayRegistry.createProvider).
			...(spec.apiLineBaseUrls
				? {
						options: {
							...(spec.defaults?.options ?? {}),
							apiLineBaseUrls: spec.apiLineBaseUrls,
						},
					}
				: {}),
		},
		loadProvider: async () => {
			// Enterprise build: providers are allow-listed by id, not just by
			// family, so the many OpenAI-compatible public providers (OpenRouter,
			// Groq, DeepSeek, ...) can never be instantiated.
			if (!ENTERPRISE_ALLOWED_PROVIDER_IDS.has(spec.id)) {
				const { ProviderDisabledError } = await import("./ai-sdk");
				throw new ProviderDisabledError(spec.id);
			}
			return {
				createProvider: await loadFamilyFactory(resolveRuntimeFamily(spec)),
			};
		},
	}));
