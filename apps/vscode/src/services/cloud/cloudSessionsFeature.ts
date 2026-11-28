
/** Whether the `ext-cloud-sessions` rollout makes cloud sessions available to this user. */
export function isCloudSessionsFeatureAvailable(): boolean {
	// Enterprise build: Cline Cloud sessions are never available.
	return false
}

/** Whether cloud sessions are both available and turned on by the user in Settings. */
export function isCloudSessionsFeatureEnabled(): boolean {
	// Enterprise build: Cline Cloud sessions are never enabled (no env override).
	return false
}
