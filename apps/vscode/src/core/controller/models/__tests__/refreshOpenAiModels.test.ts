import { APPROVED_MODELS } from "@shared/enterprise/config"
import { OpenAiModelsRequest } from "@shared/proto/cline/models"
import { describe, expect, it } from "vitest"
import { refreshOpenAiModels } from "../refreshOpenAiModels"

describe("refreshOpenAiModels (enterprise build)", () => {
	it("returns the approved Azure AI Foundry deployments without any network request", async () => {
		const result = await refreshOpenAiModels({} as never, OpenAiModelsRequest.create({}))
		expect(result.values).toEqual(APPROVED_MODELS.map((model) => model.id))
	})
})
