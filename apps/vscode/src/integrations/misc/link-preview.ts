export interface OpenGraphData {
	title?: string
	description?: string
	image?: string
	url?: string
	siteName?: string
	type?: string
}

/**
 * Enterprise build: link previews are disabled — fetching Open Graph data or
 * probing image URLs would contact arbitrary third-party sites.
 */
export async function fetchOpenGraphData(url: string): Promise<OpenGraphData> {
	return { url }
}

export async function detectImageUrl(_url: string): Promise<boolean> {
	return false
}
