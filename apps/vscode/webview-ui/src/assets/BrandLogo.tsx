import type { SVGProps } from "react"

/**
 * PLACEHOLDER brand mark for the welcome screen. Replace with the final
 * company logo (keep `currentColor` so it adapts to VS Code themes).
 */
const BrandLogo = (props: SVGProps<SVGSVGElement>) => (
	<svg fill="none" viewBox="0 0 113 113" xmlns="http://www.w3.org/2000/svg" {...props}>
		<title>Brand logo</title>
		<rect height="97" rx="22" stroke="currentColor" strokeWidth="8" width="97" x="8" y="8" />
		<path d="M40 30 V80 H76" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="11" />
	</svg>
)

export default BrandLogo
