import { launch } from "puppeteer-core"
import { FeatureDisabledError } from "@/enterprise/disabled"

interface PCRStats {
	puppeteer: { launch: typeof launch }
	executablePath: string
}

/**
 * Enterprise build: Chromium is never downloaded (upstream used
 * puppeteer-chromium-resolver, which fetches it from storage.googleapis.com).
 * Browser features only work with a locally installed Chrome/Edge.
 */
export async function ensureChromiumExists(): Promise<PCRStats> {
	throw new FeatureDisabledError("Downloading a bundled Chromium browser")
}
