import { APPROVED_MODELS, ENTERPRISE_BRAND, findApprovedModel } from "@shared/enterprise/config"
import { resolveApprovedModel, toOpenAiCompatibleModelInfo } from "@shared/enterprise/models"
import type { Mode } from "@shared/storage/types"
import { LockIcon, ShieldCheckIcon } from "lucide-react"
import { memo } from "react"
import styled from "styled-components"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useExtensionState } from "@/context/ExtensionStateContext"
import ReasoningEffortSelector from "./ReasoningEffortSelector"
import { useApiConfigurationHandlers } from "./utils/useApiConfigurationHandlers"

interface ApiOptionsProps {
	showModelOptions: boolean
	apiErrorMessage?: string
	modelIdErrorMessage?: string
	isPopup?: boolean
	currentMode: Mode
	initialModelTab?: "recommended" | "free"
}

// Dropdowns inside popups must stack above the chat input.
export const DROPDOWN_Z_INDEX = 1_002

export const DropdownContainer = styled.div<{ zIndex?: number }>`
	position: relative;
	z-index: ${(props) => props.zIndex || DROPDOWN_Z_INDEX};

	& vscode-dropdown::part(listbox) {
		position: absolute !important;
		top: 100% !important;
		bottom: auto !important;
	}
`

function formatTokens(value: number): string {
	if (value >= 1_000_000) {
		return `${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 2)}M`
	}
	return value >= 1_000 ? `${Math.round(value / 1_000)}K` : String(value)
}

/**
 * Enterprise model settings. The API provider is locked to the company Azure
 * API Management gateway (authenticated with Microsoft Entra ID), so there is
 * no provider dropdown and no API key field: developers only choose one of the
 * approved Azure AI Foundry deployments.
 */
const ApiOptions = ({ showModelOptions, apiErrorMessage, modelIdErrorMessage, currentMode }: ApiOptionsProps) => {
	const { apiConfiguration } = useExtensionState()
	const { handleModeFieldsChange } = useApiConfigurationHandlers()
	const selected = resolveApprovedModel(apiConfiguration, currentMode)
	const endpoint = apiConfiguration?.openAiBaseUrl

	const onModelChange = (modelId: string) => {
		const model = findApprovedModel(modelId)
		if (!model) {
			return
		}
		void handleModeFieldsChange(
			{
				modelId: { plan: "planModeOpenAiModelId", act: "actModeOpenAiModelId" },
				modelInfo: { plan: "planModeOpenAiModelInfo", act: "actModeOpenAiModelInfo" },
			},
			{ modelId: model.id, modelInfo: toOpenAiCompatibleModelInfo(model) },
			currentMode,
		)
	}

	return (
		<div className="flex flex-col gap-3" data-testid="enterprise-api-options">
			<div className="rounded-sm border border-solid border-(--vscode-panel-border) p-2.5 text-xs">
				<div className="flex items-center gap-1.5 font-medium mb-1">
					<LockIcon className="size-3.5" />
					<span>{ENTERPRISE_BRAND.productName} AI Gateway</span>
				</div>
				<p className="m-0 text-(--vscode-descriptionForeground)">
					All requests are sent only to the company Azure API Management gateway.
				</p>
				{endpoint && <code className="block mt-1.5 break-all text-[11px]">{endpoint}</code>}
				<div className="flex items-center gap-1.5 mt-2 text-(--vscode-descriptionForeground)">
					<ShieldCheckIcon className="size-3.5" />
					<span>
						Signed in with Microsoft Entra ID (via <code>az login</code> or your VS Code Microsoft account).
					</span>
				</div>
			</div>

			{apiErrorMessage && <p className="m-0 text-xs text-(--vscode-errorForeground)">{apiErrorMessage}</p>}

			{showModelOptions && (
				<div className="flex flex-col gap-1">
					<Label className="text-xs font-medium">Model</Label>
					<Select onValueChange={onModelChange} value={selected.id}>
						<SelectTrigger className="w-full" data-testid="enterprise-model-select">
							<SelectValue placeholder="Select a model" />
						</SelectTrigger>
						<SelectContent style={{ zIndex: DROPDOWN_Z_INDEX }}>
							{APPROVED_MODELS.map((model) => (
								<SelectItem key={model.id} value={model.id}>
									{model.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					{modelIdErrorMessage && <p className="m-0 text-xs text-(--vscode-errorForeground)">{modelIdErrorMessage}</p>}
					<div className="text-xs text-(--vscode-descriptionForeground) mt-1">
						{selected.description && <p className="m-0 mb-1">{selected.description}</p>}
						<p className="m-0">
							Context window: {formatTokens(selected.contextWindow)} tokens · Max output:{" "}
							{formatTokens(selected.maxOutputTokens)} tokens
						</p>
						<p className="m-0">
							{selected.supportsTools ? "Tool calling" : "No tool calling"} ·{" "}
							{selected.supportsImages ? "Image input" : "Text only"}
						</p>
					</div>
					{selected.supportsReasoningEffort && <ReasoningEffortSelector currentMode={currentMode} />}
				</div>
			)}
		</div>
	)
}

export default memo(ApiOptions)
