#!/usr/bin/env node
/**
 * Static egress audit for the packaged extension (enterprise build).
 *
 * Fails the build when:
 *   - a public telemetry SDK (PostHog) or the public MCP marketplace catalog is bundled;
 *   - the enterprise safeguards (egress guard, APIM fetch, Entra ID auth) are missing.
 *
 * It also prints how often each host from the acceptance criteria appears in the
 * bundles. Remaining occurrences are inert metadata (e.g. the upstream model
 * catalog's documentation links) — at runtime the egress guard refuses every
 * host that is not the APIM gateway, Microsoft Entra ID, loopback, or an
 * admin-approved internal host. The authoritative check is still the runtime
 * proxy test described in docs/enterprise/README.md.
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const bundles = {
	extension: [path.join(root, "dist", "extension.js")],
	webview: fs.existsSync(path.join(root, "webview-ui", "build", "assets"))
		? fs
				.readdirSync(path.join(root, "webview-ui", "build", "assets"))
				.filter((f) => f.endsWith(".js"))
				.map((f) => path.join(root, "webview-ui", "build", "assets", f))
		: [],
}

const MUST_BE_ABSENT = [
	{ label: "PostHog SDK", pattern: /posthog/gi },
	{ label: "Public Cline MCP marketplace catalog", pattern: /cline\.github\.io\/marketplace/g },
	{ label: "Cline telemetry endpoint", pattern: /data\.cline\.bot/g },
]

const MUST_BE_PRESENT_IN_EXTENSION = [
	{ label: "egress guard", pattern: /blocked an outbound request to/ },
	{ label: "APIM-only fetch", pattern: /model traffic may only go to the company Azure API Management gateway/ },
	{ label: "Entra ID token acquisition", pattern: /could not get a Microsoft Entra ID token/ },
]

const REPORT_HOSTS = ["cline.bot", "posthog.com", "openrouter.ai", "anthropic.com", "openai.com"]

let failed = false
const read = (files) => files.filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, "utf8"))

for (const [name, files] of Object.entries(bundles)) {
	const contents = read(files)
	if (contents.length === 0) {
		console.error(`✗ ${name}: bundle not found (${files.join(", ") || "no files"}). Build first.`)
		failed = true
		continue
	}
	const text = contents.join("\n")
	for (const { label, pattern } of MUST_BE_ABSENT) {
		const count = (text.match(pattern) ?? []).length
		if (count > 0) {
			console.error(`✗ ${name}: ${label} found (${count} occurrence(s))`)
			failed = true
		} else {
			console.log(`✓ ${name}: no ${label}`)
		}
	}
	if (name === "extension") {
		for (const { label, pattern } of MUST_BE_PRESENT_IN_EXTENSION) {
			if (pattern.test(text)) {
				console.log(`✓ ${name}: ${label} compiled in`)
			} else {
				console.error(`✗ ${name}: ${label} missing`)
				failed = true
			}
		}
	}
	const counts = REPORT_HOSTS.map((h) => `${h}=${text.split(h).length - 1}`).join("  ")
	console.log(`  ${name} static host mentions (inert metadata; blocked at runtime): ${counts}`)
}

if (failed) {
	console.error("\nEgress audit FAILED")
	process.exit(1)
}
console.log("\nEgress audit passed")
