import type { NextRequest } from 'next/server'

import { handleReportAccess } from '@/lib/report-access-server'

/**
 * POST /api/report-access, the research report email gate, posted as JSON (`ReportAccessRequest` in
 * src/lib/report-access.ts). Answers `ReportAccessResponse`, never cached. The flow is in src/lib/report-access-server.ts.
 *
 * /api is outside the proxy matcher, so the brand is resolved there from the Host header, as /api/subscribe does.
 * Rate limiting is a firewall rule on this path, not code. The function region is pinned project-wide in vercel.json.
 */

export function POST(request: NextRequest) {
  return handleReportAccess(request)
}
