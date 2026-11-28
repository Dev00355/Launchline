#!/usr/bin/env node
// Cross-platform replacement for proto-lint.sh (works on Windows without bash).
// 1. `buf lint` + `buf format -w` when buf is installed (optional, as before).
// 2. Fails if an RPC name contains repeated capital letters (e.g. getAPIStatus),
//    which breaks the generated TypeScript/Go names.
import { spawnSync } from "node:child_process"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const run = (args) => spawnSync("buf", args, { cwd: root, stdio: "inherit", shell: process.platform === "win32" })

const lint = run(["lint"])
if (lint.error) {
	console.warn("buf is not installed; skipping `buf lint` / `buf format` (optional).")
} else if (run(["format", "-w", "--exit-code"]).status !== 0) {
	console.log("Proto files were formatted")
}

const protoFiles = []
const walk = (dir) => {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name)
		if (entry.isDirectory()) walk(full)
		else if (entry.name.endsWith(".proto")) protoFiles.push(full)
	}
}
walk(path.join(root, "proto"))

const offenders = []
for (const file of protoFiles) {
	readFileSync(file, "utf8")
		.split(/\r?\n/)
		.forEach((line, index) => {
			if (/rpc .*[A-Z][A-Z].*[(]/.test(line)) {
				offenders.push(`${path.relative(root, file)}:${index + 1}: ${line.trim()}`)
			}
		})
}
if (offenders.length > 0) {
	console.error(offenders.join("\n"))
	console.error("Error: Proto RPC names cannot contain repeated capital letters")
	process.exit(1)
}
