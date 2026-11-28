import type { FeatureFlag } from "@launchline/shared";

/**
 * Enterprise build: remote, account-scoped feature flags (previously evaluated
 * against PostHog for a signed-in Cline account) are removed. There is no Cline
 * account and no outbound feature-flag traffic, so every account-gated rollout
 * flag fails closed.
 */
export async function isClineAccountFeatureEnabled(
	_flag: FeatureFlag,
): Promise<boolean> {
	return false;
}
