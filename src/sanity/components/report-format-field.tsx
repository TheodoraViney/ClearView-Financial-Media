import type { ComponentType } from 'react'
import { type FieldProps, type StringInputProps, useFormValue } from 'sanity'

import { type ResearchReportFormat, researchReportFormat } from '@/lib/research-report'

type FieldCopy = { title?: string; description?: string }

// Schema titles cannot depend on values, so a field that means something else per format swaps its copy here.
export function formatAwareField(copy: Record<ResearchReportFormat, FieldCopy>): ComponentType<FieldProps> {
  function FormatAwareField(props: FieldProps) {
    const format = researchReportFormat(useFormValue(['format']))

    return props.renderDefault({ ...props, ...copy[format] })
  }

  return FormatAwareField
}

export function ReportFormatInput(props: StringInputProps) {
  return props.renderDefault({ ...props, value: researchReportFormat(props.value) })
}
