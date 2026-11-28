import { CreateHookRequest, CreateHookResponse } from "@shared/proto/cline/file"
import fs from "fs/promises"
import path from "path"
import { HookDiscoveryCache } from "../../hooks/HookDiscoveryCache"
import { getHookTemplate } from "../../hooks/templates"
import { findExistingHook, isValidHookType, VALID_HOOK_TYPES } from "../../hooks/utils"
import { Controller } from ".."
import { refreshHooks } from "./refreshHooks"

export async function createHook(
	controller: Controller,
	request: CreateHookRequest,
	globalHooksDirOverride?: string,
): Promise<CreateHookResponse> {
	const { hookName, isGlobal, workspaceName } = request

	// Validate hook name is one of the valid hook types
	if (!isValidHookType(hookName)) {
		throw new Error(`Invalid hook type: "${hookName}". Valid hook types are: ${VALID_HOOK_TYPES.join(", ")}`)
	}

	// Refuse a duplicate when the same hook already exists in the legacy
	// `.clinerules/hooks` folder (both folders run).
	const existing = await findExistingHook(hookName, isGlobal, workspaceName, globalHooksDirOverride)
	if (existing.hookPath) {
		throw new Error(`Hook ${hookName} already exists at ${existing.hookPath}`)
	}

	// Target directory: the first lookup directory, i.e. `.launchlinerules/hooks`
	// for workspace hooks (or the global hooks directory).
	const hooksDir = existing.searchedDirs[0]

	// Ensure directory exists
	await fs.mkdir(hooksDir, { recursive: true })

	const hookFileName = process.platform === "win32" ? `${hookName}.ps1` : hookName
	const hookPath = path.join(hooksDir, hookFileName)

	// Check if already exists
	try {
		await fs.stat(hookPath)
		throw new Error(`Hook ${hookName} already exists at ${hookPath}`)
	} catch (error) {
		// Good - file doesn't exist yet
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
			throw error
		}
	}

	// Get template content
	const templateContent = getHookTemplate(hookName)

	// Write file WITHOUT executable permissions (644) so hook is toggled off by default
	// User can enable it later when they're ready
	const mode = 0o644
	await fs.writeFile(hookPath, templateContent, { mode })

	// Invalidate hook discovery cache
	await HookDiscoveryCache.getInstance().invalidateAll()

	// Return updated hooks state
	const hooksToggles = await refreshHooks(controller, undefined, globalHooksDirOverride)
	return CreateHookResponse.create({ hooksToggles })
}
