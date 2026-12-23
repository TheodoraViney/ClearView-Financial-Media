/** Anchor attributes for a menu link the editor set to open in a new tab. */
export function newTabProps(newTab?: boolean) {
  return newTab ? ({ target: '_blank', rel: 'noopener noreferrer' } as const) : {}
}
