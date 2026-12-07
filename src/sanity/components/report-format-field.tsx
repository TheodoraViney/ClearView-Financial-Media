import type { ComponentType } from 'react'
import { type FieldProps, type StringInputProps, useFormValue } from 'sanity'

import { type ResearchReportFormat, researchReportFormat } from '@/lib/research-report'

type FieldCopy = { title?: string; description?: string }

/**
 * A research report field whose title and description follow the report's format (`format` on the document), for a
 * field that stays visible in both formats but means something else in each. Schema titles cannot depend on values.
 */
export function formatAwareField(copy: Record<ResearchReportFormat, FieldCopy>): ComponentType<FieldProps> {
  function FormatAwareField(props: FieldProps) {
    const format = researchReportFormat(useFormValue(['format']))

    return props.renderDefault({ ...props, ...copy[format] })
  }

  return FormatAwareField
}

/** The format radio, showing a report without a value, as every migrated one, as the PDF landing page it renders as. */
export function ReportFormatInput(props: StringInputProps) {
  return props.renderDefault({ ...props, value: researchReportFormat(props.value) })
}
