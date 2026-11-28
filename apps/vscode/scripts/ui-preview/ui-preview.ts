#!/usr/bin/env bun
/**
 * UI preview: renders the REAL built webview (webview-ui/build) in headless
 * Chromium behind a mock VS Code host and saves screenshots of the main
 * screens. Use it to check logo, text and theme changes without packaging and
 * installing the extension.
 *
 * Usage (from apps/vscode):
 *   bun run build:webview          # rebuild the webview after UI changes
 *   bun run ui:preview             # -> ui-preview/screenshots/*.png
 *   bun run ui:preview -- --light  # light theme
 *
 * Requires a Chromium for Playwright (`bunx playwright install chromium` once),
 * or set UI_PREVIEW_CHROMIUM=/path/to/chrome to use an installed browser.
 * Only the panel content is real; the surrounding VS Code frame is a mock and
 * the task/history data is sample data. Nothing here is shipped in the .vsix.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { chromium } from "@playwright/test"
import { DEFAULT_AUTO_APPROVAL_SETTINGS } from "@shared/AutoApprovalSettings"
import { DEFAULT_BROWSER_SETTINGS } from "@shared/BrowserSettings"
import { ENTERPRISE_BRAND, ENTERPRISE_NETWORK_DEFAULTS } from "@shared/enterprise/config"
import { applyEnterpriseApiConfiguration } from "@shared/enterprise/models"

const root = path.resolve(import.meta.dir, "../..")
const buildDir = path.join(root, "webview-ui", "build")
const outDir = path.join(root, "ui-preview")
const siteDir = path.join(outDir, "site")
const shotsDir = path.join(outDir, "screenshots")
const light = process.argv.includes("--light")

if (!existsSync(path.join(buildDir, "assets", "index.js"))) {
	console.error("webview-ui/build is missing. Run `bun run build:webview` first.")
	process.exit(1)
}

// ---------------------------------------------------------------- sample state
const now = Date.now()
const t0 = now - 60_000
const product = ENTERPRISE_BRAND.productName
const apiConfiguration = applyEnterpriseApiConfiguration({}, ENTERPRISE_NETWORK_DEFAULTS)
const workspace = "/repo/orders-service"
const baseState = {
	version: JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")).version,
	clineMessages: [],
	queuedPrompts: [],
	taskHistory: [
		{
			id: "t1",
			ts: now - 3_600_000,
			task: "Add pagination to the orders API and update the tests",
			tokensIn: 12000,
			tokensOut: 2100,
			totalCost: 0,
		},
		{
			id: "t2",
			ts: now - 86_400_000,
			task: "Explain how the retry middleware in src/http works",
			tokensIn: 8000,
			tokensOut: 900,
			totalCost: 0,
		},
	],
	shouldShowAnnouncement: false,
	autoApprovalSettings: DEFAULT_AUTO_APPROVAL_SETTINGS,
	browserSettings: DEFAULT_BROWSER_SETTINGS,
	preferredLanguage: "English",
	mode: "act",
	platform: "linux",
	environment: "selfHosted",
	telemetrySetting: "disabled",
	distinctId: "preview",
	planActSeparateModelsSetting: false,
	enableCheckpointsSetting: true,
	mcpDisplayMode: "plain",
	globalClineRulesToggles: {},
	localClineRulesToggles: { [`${workspace}/.launchlinerules/coding-standards.md`]: true },
	localCursorRulesToggles: {},
	localWindsurfRulesToggles: {},
	localAgentsRulesToggles: {},
	localWorkflowToggles: {},
	globalWorkflowToggles: {},
	shellIntegrationTimeout: 4000,
	terminalReuseEnabled: true,
	vscodeTerminalExecutionMode: "vscodeTerminal",
	defaultTerminalProfile: "default",
	isNewUser: false,
	welcomeViewCompleted: true,
	mcpResponsesCollapsed: false,
	useAutoCondense: true,
	compactionStrategy: "basic",
	webSearchEnabled: false,
	subagentsEnabled: false,
	worktreesEnabled: { user: true, featureFlag: false },
	cloudSessionsAvailable: false,
	cloudSessionsEnabled: false,
	favoritedModelIds: [],
	lastDismissedInfoBannerVersion: 1,
	lastDismissedModelBannerVersion: 1,
	lastDismissedCliBannerVersion: 1,
	optOutOfRemoteConfig: false,
	remoteConfigAvailable: false,
	remoteConfigSettings: {},
	backgroundCommandRunning: false,
	foregroundCommandRunning: false,
	backgroundEditEnabled: false,
	showFeatureTips: false,
	globalSkillsToggles: {},
	localSkillsToggles: {},
	workspaceRoots: [{ path: workspace, name: "orders-service" }],
	primaryRootIndex: 0,
	isMultiRootWorkspace: false,
	multiRootSetting: { user: false, featureFlag: false },
	hooksEnabled: false,
	apiConfiguration,
	banners: [],
	welcomeBanners: [],
	dismissedBanners: [],
}
const taskPrompt = {
	ts: t0,
	type: "say",
	say: "task",
	text: "Add pagination to the GET /orders endpoint (page + pageSize query params, default 50) and update the tests.",
}
const taskMessages = [
	taskPrompt,
	{
		ts: t0 + 1000,
		type: "say",
		say: "api_req_started",
		text: JSON.stringify({ request: "", tokensIn: 9120, tokensOut: 640, cost: 0 }),
	},
	{
		ts: t0 + 2000,
		type: "say",
		say: "text",
		text: "I'll look at the orders route and its tests first, then add `page`/`pageSize` handling with validation.",
	},
	{
		ts: t0 + 3000,
		type: "say",
		say: "tool",
		text: JSON.stringify({ tool: "readFile", path: "src/routes/orders.ts", content: `${workspace}/src/routes/orders.ts` }),
	},
	{
		ts: t0 + 4000,
		type: "say",
		say: "api_req_started",
		text: JSON.stringify({ request: "", tokensIn: 11800, tokensOut: 1210, cost: 0 }),
	},
	{
		ts: t0 + 5000,
		type: "say",
		say: "text",
		text: "The handler currently returns every order. I'll add pagination and keep the response shape backwards compatible.",
	},
	{
		ts: t0 + 6000,
		type: "ask",
		ask: "tool",
		text: JSON.stringify({
			tool: "editedExistingFile",
			path: "src/routes/orders.ts",
			diff: "------- SEARCH\n  const orders = await repo.findAll()\n=======\n  const page = Math.max(1, Number(req.query.page ?? 1))\n+++++++ REPLACE",
		}),
	},
]
const authError = `${product} could not get a Microsoft Entra ID token for the company AI gateway.\nSign in using one of these options, then retry:\n  1. Run \`az login\` in a terminal (Azure CLI), or\n  2. Run the command "${product}: Sign in with Microsoft" from the Command Palette.\nIf the problem persists, contact ${ENTERPRISE_BRAND.supportContact}.`
const states: Record<string, unknown> = {
	home: baseState,
	task: { ...baseState, clineMessages: taskMessages, currentTaskItem: baseState.taskHistory[0] },
	error: {
		...baseState,
		currentTaskItem: baseState.taskHistory[0],
		clineMessages: [
			taskPrompt,
			{
				ts: t0 + 1000,
				type: "say",
				say: "api_req_started",
				text: JSON.stringify({ request: "", cancelReason: "streaming_failed", streamingFailedMessage: authError }),
			},
			{ ts: t0 + 2000, type: "ask", ask: "api_req_failed", text: authError },
		],
	},
}

// ------------------------------------------------------------- harness page
const themes = readFileSync(path.join(root, "webview-ui", ".storybook", "themes.ts"), "utf8")
const themeName = light ? "mockVSCodeLightTheme" : "mockVSCodeDarkTheme"
const themeStart = themes.indexOf(`const ${themeName}`)
const themeBlock = themeStart >= 0 ? themes.slice(themeStart, themes.indexOf("\n}", themeStart)) : ""
const cssVars = [...themeBlock.matchAll(/"(--vscode-[^"]+)":\s*['"]([^'"]*)['"]/g)].map(([, k, v]) => `${k}:${v}`).join(";")
const chromeBg = light ? "#f3f3f3" : "#181818"

const unaryReplies = {
	listProviders: { providers: [{ id: "openai-compatible", name: "OpenAI Compatible", usageCostDisplay: "hide" }] },
	getAvailableTerminalProfiles: { profiles: [] },
	listWorktrees: { isGitRepo: true, isMultiRoot: false, isSubfolder: false, worktrees: [] },
}
const html = `<!doctype html><html><head><meta charset="utf-8">
<style>:root{${cssVars}}
html,body{margin:0;height:100%;background:${chromeBg}}
#chrome{display:flex;height:100vh;font-family:-apple-system,"Segoe UI",sans-serif}
#activity{width:48px;background:${chromeBg};border-right:1px solid #8883;display:flex;flex-direction:column;align-items:center;padding-top:8px;gap:14px}
#activity .ico{width:24px;height:24px;opacity:.35;border-radius:4px;background:#8886}
#activity .brand{width:26px;height:26px;opacity:1;background:none;${light ? "" : "filter:invert(1);"}}
#side{flex:1;display:flex;flex-direction:column;background:var(--vscode-sideBar-background)}
#title{height:35px;display:flex;align-items:center;justify-content:space-between;padding:0 8px 0 20px;font-size:11px;letter-spacing:.04em;color:var(--vscode-foreground);text-transform:uppercase}
#title .btns{display:flex;gap:10px;opacity:.85;font-size:14px}
#root{flex:1;min-height:0;position:relative;transform:translateZ(0);overflow:hidden}
</style>
<link rel="stylesheet" href="assets/index.css">
<script>
window.__streams={};
const UNARY=${JSON.stringify(unaryReplies)};
const DEFAULT_REPLY={settings:[],values:[],profiles:[],entries:[],worktrees:[]};
function reply(id,message){window.postMessage({type:"grpc_response",grpc_response:{request_id:id,message,is_streaming:true}},"*")}
window.acquireVsCodeApi=function(){return{postMessage(msg){
  if(msg.type!=="grpc_request")return;const r=msg.grpc_request;
  if(r.is_streaming){(window.__streams[r.method]=window.__streams[r.method]||[]).push(r.request_id);
    if(r.method==="subscribeToState")setTimeout(()=>reply(r.request_id,{stateJson:JSON.stringify(window.__state)}),0);return}
  setTimeout(()=>window.postMessage({type:"grpc_response",grpc_response:{request_id:r.request_id,message:UNARY[r.method]||DEFAULT_REPLY}},"*"),0)
},getState(){return{}},setState(){}}};
window.__fire=function(method){(window.__streams[method]||[]).forEach((id)=>reply(id,{}))};
</script></head><body>
<div id="chrome"><div id="activity"><img class="ico brand" src="icon.svg"><div class="ico"></div><div class="ico"></div><div class="ico"></div></div>
<div id="side"><div id="title"><span>${product}</span><span class="btns"><span class="codicon codicon-add"></span><span class="codicon codicon-wrench"></span><span class="codicon codicon-history"></span><span class="codicon codicon-settings-gear"></span></span></div><div id="root"></div></div></div>
<script>document.write('<script src="state-'+(new URLSearchParams(location.search).get("state")||"home")+'.js"><\\/script>')</script>
<script type="module" src="assets/index.js"></script>
</body></html>`

rmSync(siteDir, { recursive: true, force: true })
mkdirSync(siteDir, { recursive: true })
mkdirSync(shotsDir, { recursive: true })
cpSync(path.join(buildDir, "assets"), path.join(siteDir, "assets"), { recursive: true })
cpSync(path.join(root, "assets", "icons", "icon.svg"), path.join(siteDir, "icon.svg"))
writeFileSync(path.join(siteDir, "index.html"), html)
for (const [name, state] of Object.entries(states)) {
	writeFileSync(path.join(siteDir, `state-${name}.js`), `window.__state=${JSON.stringify(state)};`)
}

// ------------------------------------------------------------ serve + shoot
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 0,
	fetch(req) {
		const file = path.join(siteDir, decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, "") || "index.html")
		return file.startsWith(siteDir) && existsSync(file)
			? new Response(Bun.file(file))
			: new Response("not found", { status: 404 })
	},
})
const base = `http://127.0.0.1:${server.port}`
// UI_PREVIEW_CHROMIUM: path to a Chrome/Chromium binary, if Playwright's own
// browser download is unavailable (e.g. a pre-installed Chromium).
const executablePath = process.env.UI_PREVIEW_CHROMIUM || undefined
const browser = await chromium.launch(executablePath ? { executablePath, args: ["--no-sandbox"] } : {})
const page = await browser.newPage({ viewport: { width: 470, height: 900 }, deviceScaleFactor: 2 })
const errors: string[] = []
page.on("pageerror", (e) => errors.push(e.message))
const open = async (state: string) => {
	await page.goto(`${base}/index.html?state=${state}`)
	await page.waitForTimeout(2500)
}
const suffix = light ? "-light" : ""
await open("home")
await page.screenshot({ path: path.join(shotsDir, `1-home${suffix}.png`) })
await page.evaluate(() => (window as unknown as { __fire: (m: string) => void }).__fire("subscribeToSettingsButtonClicked"))
await page.waitForTimeout(1500)
await page.screenshot({ path: path.join(shotsDir, `2-settings-model${suffix}.png`) })
const about = page.locator('[data-testid="tab-about"], [role="tab"]:has-text("About"), button:has-text("About")').first()
if (await about.count()) {
	await about.click()
	await page.waitForTimeout(800)
	await page.screenshot({ path: path.join(shotsDir, `5-settings-about${suffix}.png`) })
}
await open("home")
const rules = page.getByLabel("Show Customize").first()
if (await rules.count()) {
	await rules.click()
	await page.waitForTimeout(1200)
	await page.screenshot({ path: path.join(shotsDir, `6-rules-panel${suffix}.png`) })
}
await open("task")
await page.screenshot({ path: path.join(shotsDir, `3-task-edit-approval${suffix}.png`) })
await open("error")
await page.screenshot({ path: path.join(shotsDir, `4-entra-id-sign-in-error${suffix}.png`) })
await browser.close()
server.stop(true)

console.log(`Screenshots written to ${path.relative(process.cwd(), shotsDir) || shotsDir}`)
if (errors.length) {
	console.warn(
		`Page errors (often a field missing from the sample state in ui-preview.ts):\n- ${[...new Set(errors)].join("\n- ")}`,
	)
}
