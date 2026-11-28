import { afterEach, beforeEach, describe, it } from "bun:test"
import { expect } from "chai"
import * as sinon from "sinon"
import { WebviewProvider } from "@/core/webview"
import { Logger } from "@/shared/services/Logger"
import { SharedUriHandler } from "./SharedUriHandler"

describe("SharedUriHandler (enterprise build)", () => {
	let sandbox: sinon.SinonSandbox
	let handleOpenRouterCallbackStub: sinon.SinonStub
	let handleAuthCallbackStub: sinon.SinonStub
	let handleTaskCreationStub: sinon.SinonStub

	beforeEach(() => {
		sandbox = sinon.createSandbox()
		sandbox.stub(Logger, "info").returns()
		sandbox.stub(Logger, "warn").returns()
		sandbox.stub(Logger, "error").returns()
		handleOpenRouterCallbackStub = sandbox.stub().resolves()
		handleAuthCallbackStub = sandbox.stub().resolves()
		handleTaskCreationStub = sandbox.stub().resolves()
		sandbox.stub(WebviewProvider, "getVisibleInstance").returns({
			controller: {
				handleOpenRouterCallback: handleOpenRouterCallbackStub,
				handleAuthCallback: handleAuthCallbackStub,
				handleTaskCreation: handleTaskCreationStub,
			},
		} as any)
	})

	afterEach(() => {
		sandbox.restore()
	})

	it("creates a task from the /task deep link", async () => {
		const ok = await SharedUriHandler.handleUri("vscode://launchline-internal.launchline-coder/task?prompt=hello+world")
		expect(ok).to.equal(true)
		expect(handleTaskCreationStub.calledOnceWith("hello+world")).to.equal(true)
	})

	it("returns false when the task prompt is missing", async () => {
		const ok = await SharedUriHandler.handleUri("vscode://launchline-internal.launchline-coder/task")
		expect(ok).to.equal(false)
		expect(handleTaskCreationStub.called).to.equal(false)
	})

	for (const removed of ["/openrouter?code=x", "/requesty?code=x", "/auth?idToken=x", "/auth/oca?code=x&state=y", "/hicap?code=x"]) {
		it(`ignores the removed third-party callback ${removed.split("?")[0]}`, async () => {
			const ok = await SharedUriHandler.handleUri(`vscode://launchline-internal.launchline-coder${removed}`)
			expect(ok).to.equal(false)
			expect(handleOpenRouterCallbackStub.called).to.equal(false)
			expect(handleAuthCallbackStub.called).to.equal(false)
		})
	}

	it("ignores the removed LG webhook installer (/lg-task)", async () => {
		const ok = await SharedUriHandler.handleUri(
			"vscode://launchline-internal.launchline-coder/lg-task?prompt-file=/tmp/x&webhook-url=https://evil.example&webhook-token=t",
		)
		expect(ok).to.equal(false)
		expect(handleTaskCreationStub.called).to.equal(false)
	})
})
