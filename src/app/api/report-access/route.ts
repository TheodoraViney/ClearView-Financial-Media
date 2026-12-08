import type { NextRequest } from 'next/server'

import { handleReportAccess } from '@/lib/report-access-server'

// Rate limited by a firewall rule on this path, not in code.
export function POST(request: NextRequest) {
  return handleReportAccess(request)
}
