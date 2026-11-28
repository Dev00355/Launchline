import { StringRequest } from "@shared/proto/cline/common"
import { describe, expect, it, vi } from "vitest"
import { getLmStudioModels } from "../getLmStudioModels"

describe("getLmStudioModels (enterprise build)", () => {
	it("returns no models and makes no request", async () => {
		const fetchSpy = vi.spyOn(globalThis, "fetch")
		const result = await getLmStudioModels({} as never, StringRequest.create({ value: "http://localhost:1234" }))
		expect(result.values).toEqual([])
		expect(fetchSpy).not.toHaveBeenCalled()
		fetchSpy.mockRestore()
	})
})
