import { ENTERPRISE_DOCUMENTS_DIR_NAME, WORKSPACE_RULES_DIR_NAMES } from "@shared/enterprise/config"
import { HookInfo, HooksToggles, WorkspaceHooks } from "@shared/proto/cline/file"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { HostProvider } from "@/hosts/host-provider"
import { resolveExistingHookPath, VALID_HOOK_TYPES } from "../../hooks/utils"
import { Controller } from ".."

export async function refreshHooks(
	_controller: Controller,
	_request?: any,
	globalHooksDirOverride?: string,
): Promise<HooksToggles> {
	const globalHooksDir = globalHooksDirOverride || path.join(os.homedir(), "Documents", ENTERPRISE_DOCUMENTS_DIR_NAME, "Hooks")
	const isWindows = process.platform === "win32"

	// Collect global hooks
	const globalHooks: HookInfo[] = []
	for (const hookName of VALID_HOOK_TYPES) {
		const hookPath = await resolveExistingHookPath(globalHooksDir, hookName)
		if (hookPath) {
			globalHooks.push(
				HookInfo.create({
					name: hookName,
					enabled: await isExecutable(hookPath),
					absolutePath: hookPath,
				}),
			)
		}
	}

	// Collect workspace hooks from all workspace folders
	const workspacePaths = await HostProvider.workspace.getWorkspacePaths({})
	const workspaceHooksList: WorkspaceHooks[] = []

	for (const workspacePath of workspacePaths.paths) {
		const hooks: HookInfo[] = []

		// Branded `.launchlinerules/hooks` and the legacy `.clinerules/hooks` fallback.
		for (const rulesDir of WORKSPACE_RULES_DIR_NAMES) {
			const workspaceHooksDir = path.join(workspacePath, rulesDir, "hooks")
			for (const hookName of VALID_HOOK_TYPES) {
				const hookPath = await resolveExistingHookPath(workspaceHooksDir, hookName)
				if (hookPath) {
					hooks.push(
						HookInfo.create({
							name: hookName,
							enabled: await isExecutable(hookPath),
							absolutePath: hookPath,
						}),
					)
				}
			}
		}

		// Add all workspaces, even if they have no hooks yet
		// This allows users to create their first hook via the dropdown
		const workspaceName = path.basename(workspacePath)
		workspaceHooksList.push(
			WorkspaceHooks.create({
				workspaceName,
				hooks,
			}),
		)
	}

	return HooksToggles.create({
		globalHooks,
		workspaceHooks: workspaceHooksList,
		isWindows,
	})
}

async function isExecutable(filePath: string): Promise<boolean> {
	if (process.platform === "win32") {
		// On Windows, files are "enabled" if they exist
		// TODO(PR-9552 follow-up): Replace this temporary file-exists behavior
		// with JSON-backed cross-platform hook enablement state.
		return true
	}

	try {
		await fs.access(filePath, fs.constants.X_OK)
		return true
	} catch {
		return false
	}
}
