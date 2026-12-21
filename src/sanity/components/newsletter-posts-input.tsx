import { SyncIcon } from '@sanity/icons/Sync'
import { Box, Button, Dialog, Flex, Stack, Text } from '@sanity/ui'
import { useId, useState } from 'react'
import { type ArrayOfObjectsInputProps, PatchEvent, set, useClient, useFormValue } from 'sanity'

import { isEditorialBrandKey } from '@/brands'
import { apiVersion } from '@/sanity/env'
import { fetchIssueArticles, type LatestPost, postReferences, sendTimeLabel } from '@/sanity/newsletter-articles'

/**
 * Posts of a newsletter issue: the default list, then Refresh articles, the same as the document action. It shows the
 * articles it would put in and replaces the list only when the editor confirms, so what goes out is what they saw.
 * Hidden while the issue is scheduled or sent (the field is read-only then).
 */

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'confirm'; posts: LatestPost[] }
  | { status: 'error'; message: string }

export function NewsletterPostsInput(props: ArrayOfObjectsInputProps) {
  const { onChange, readOnly } = props
  const brand = useFormValue(['brand']) as string | undefined
  const scheduledAt = useFormValue(['scheduledAt']) as string | undefined
  const client = useClient({ apiVersion })
  const [state, setState] = useState<State>({ status: 'idle' })
  const dialogId = useId()

  const editorialBrand = brand && isEditorialBrandKey(brand) ? brand : null
  const until = sendTimeLabel(scheduledAt)

  const load = async () => {
    if (!editorialBrand) {
      return
    }

    setState({ status: 'loading' })

    try {
      const posts = await fetchIssueArticles(client, { brand: editorialBrand, until: scheduledAt })

      setState(
        posts.length > 0
          ? { status: 'confirm', posts }
          : { status: 'error', message: `No published articles ${until}.` },
      )
    } catch {
      setState({ status: 'error', message: 'Could not read the latest articles. Try again.' })
    }
  }

  const replace = (posts: LatestPost[]) => {
    onChange(PatchEvent.from(set(postReferences(posts.map((post) => post._id)))))
    setState({ status: 'idle' })
  }

  return (
    <Stack gap={3}>
      {props.renderDefault(props)}

      {!readOnly && editorialBrand && (
        <Flex align="center" gap={3} wrap="wrap">
          <Button
            icon={SyncIcon}
            mode="ghost"
            text={state.status === 'loading' ? 'Refreshing…' : 'Refresh articles'}
            disabled={state.status === 'loading'}
            onClick={() => void load()}
          />
          <Text muted size={1}>
            {state.status === 'error' ? state.message : `Latest articles ${until}.`}
          </Text>
        </Flex>
      )}

      {state.status === 'confirm' && (
        <Dialog
          id={dialogId}
          header="Refresh articles"
          width={1}
          onClose={() => setState({ status: 'idle' })}
          footer={
            <Flex gap={2} justify="flex-end" padding={3}>
              <Button mode="bleed" text="Cancel" onClick={() => setState({ status: 'idle' })} />
              <Button tone="primary" text="Replace articles" onClick={() => replace(state.posts)} />
            </Flex>
          }
        >
          <Box padding={4}>
            <Stack gap={4}>
              <Text size={1}>Replace the articles with these {state.posts.length}, published {until}:</Text>
              <Stack as="ol" gap={3} style={{ margin: 0, paddingLeft: '1.25em' }}>
                {state.posts.map((post) => (
                  <Text as="li" key={post._id} size={1}>
                    {post.title || 'Untitled'}
                  </Text>
                ))}
              </Stack>
            </Stack>
          </Box>
        </Dialog>
      )}
    </Stack>
  )
}
