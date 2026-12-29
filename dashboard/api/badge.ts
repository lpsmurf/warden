import type { IncomingMessage, ServerResponse } from "node:http";

const WARDEN_LOGO_DATA_URI =
  "data:image/png;base64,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";

const BADGE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="166" height="32" viewBox="0 0 166 32" role="img" aria-label="Secured by Warden">
  <defs>
    <clipPath id="warden-logo-clip">
      <rect x="7" y="6" width="20" height="20" rx="4" />
    </clipPath>
  </defs>
  <rect x="0.5" y="0.5" width="165" height="31" rx="7.5" fill="#141716" stroke="#232826" />
  <image href="${WARDEN_LOGO_DATA_URI}" x="7" y="6" width="20" height="20" clip-path="url(#warden-logo-clip)" preserveAspectRatio="xMidYMid slice" />
  <text x="35" y="20" fill="#E8ECE9" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12" font-weight="500">Secured by Warden</text>
</svg>`;

export default function handler(
  _req: IncomingMessage,
  res: ServerResponse
): void {
  res.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(BADGE_SVG);
}
