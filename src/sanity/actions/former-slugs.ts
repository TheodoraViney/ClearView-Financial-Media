import { type DocumentActionComponent, getPairTarget, useDocumentOperation } from 'sanity'
import { useDocumentPane } from 'sanity/structure'

import { formerSlugsAfterPublish, isCompanyEngagementPageId } from '@/lib/company-engagement'

type SlugFields = { slug?: { current?: string }; formerSlugs?: string[] }

/**
 * The Company Engagement page's Publish, wrapped: when the draft's slug differs from the published one, the published
 * slug is added to `formerSlugs` (and the new one taken off) in the draft just before it is published, so the old
 * address and every company profile under it get a 301 from the proxy. The built-in action does the rest, its checks
 * and states included. Any other document gets the built-in action unchanged.
 *
 * A Studio action rather than a webhook or a Sanity Function: nothing to deploy outside the Studio, and the list is part
 * of the same publish. A slug changed through the API bypasses it; FORMER_SLUG_SEED covers the address the page had
 * before the field existed.
 */
export function withFormerSlugs(original: DocumentActionComponent): DocumentActionComponent {
  const PublishWithFormerSlugs: DocumentActionComponent = (props) => {
    const description = original(props)
    // The same target as the built-in Publish (the pane's draft, release version or variant), so the patch lands in
    // the document that action publishes.
    const { targetDocumentState } = useDocumentPane()
    const { patch } = useDocumentOperation(props.id, props.type, getPairTarget(targetDocumentState))

    if (!description || !isCompanyEngagementPageId(props.id)) {
      return description
    }

    return {
      ...description,
      onHandle: () => {
        const draft = props.draft as SlugFields | null
        const published = props.published as SlugFields | null
        const formerSlugs = formerSlugsAfterPublish(
          draft?.formerSlugs ?? published?.formerSlugs,
          published?.slug?.current,
          draft?.slug?.current,
        )

        if (formerSlugs) {
          patch.execute([{ set: { formerSlugs } }])
        }

        description.onHandle?.()
      },
    }
  }

  PublishWithFormerSlugs.action = original.action
  return PublishWithFormerSlugs
}
