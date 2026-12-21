import { AddIcon } from '@sanity/icons/Add'
import { SyncIcon } from '@sanity/icons/Sync'
import { Box, Button, Card, Dialog, Flex, Stack, Text } from '@sanity/ui'
import { type ReactNode, useEffect, useId, useState } from 'react'
import { type ArrayOfObjectsInputProps, insert, PatchEvent, set, setIfMissing, useClient, useFormValue } from 'sanity'

import { isEditorialBrandKey } from '@/brands'
import { apiVersion } from '@/sanity/env'
import {
  fetchIssueArticles,
  fetchPostsState,
  fetchScheduledPostsToAdd,
  type LatestPost,
  type PostState,
  postReferences,
  sendTimeLabel,
  ukDateTimeLabel,
} from '@/sanity/newsletter-articles'
import { thumbnailUrl } from '@/sanity/thumbnail'

/**
 * Posts of a newsletter issue: the default list, then
 * - Refresh articles, the same as the document action. It shows the articles it would put in and replaces the list
 *   only when the editor confirms, so what goes out is what they saw;
 * - posts set with Schedule publish that go live by the send time and are not in the list, each with Add. Studio's
 *   reference search cannot offer them: it searches the Studio's own perspective, which holds no other release;
 * - a note on the posts that are not published: when each goes live, and a warning for one that goes live after the
 *   send time or is neither published nor scheduled. The server refuses to send such an issue.
 * Refresh and Add are hidden while the issue is scheduled or sent (the field is read-only then); the note stays.
 */

const THUMBNAIL_PX = 33
const DEBOUNCE_MS = 400

/** The articles of a dialog or list, in email order: thumbnail, title, and the go-live time of a scheduled one. */
export function NewsletterPostList({
  posts,
  numbered = true,
  action,
}: {
  posts: LatestPost[]
  numbered?: boolean
  action?: (post: LatestPost) => ReactNode
}) {
  return (
    <Stack as="ol" gap={2} style={{ margin: 0, padding: 0, listStyle: 'none' }}>
      {posts.map((post, index) => {
        const thumbnail = thumbnailUrl(post.imageRef)

        return (
          <Flex as="li" key={post._id} align="center" gap={3}>
            {numbered && (
              <Text muted size={1} style={{ minWidth: '1.25em', textAlign: 'right' }}>
                {index + 1}.
              </Text>
            )}
            <Card
              radius={2}
              tone="transparent"
              style={{ flex: 'none', width: THUMBNAIL_PX, height: THUMBNAIL_PX, overflow: 'hidden' }}
            >
              {thumbnail && (
                // Studio only, a CDN thumbnail already sized by the URL: next/image does not apply.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbnail} alt="" width={THUMBNAIL_PX} height={THUMBNAIL_PX} style={{ display: 'block' }} />
              )}
            </Card>
            <Stack flex={1} gap={2}>
              <Text size={1}>{post.title || 'Untitled'}</Text>
              {post.goesLiveAt && (
                <Text muted size={0}>
                  Scheduled: goes live {ukDateTimeLabel(post.goesLiveAt)}
                </Text>
              )}
            </Stack>
            {action?.(post)}
          </Flex>
        )
      })}
    </Stack>
  )
}

type State =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'confirm'; posts: LatestPost[] }
  | { status: 'error'; message: string }

type RefItem = { _ref?: string }

type Notes = { warnings: string[]; scheduled: string[] }

const NO_NOTES: Notes = { warnings: [], scheduled: [] }

/** What to say about the issue's posts that are not published, from their state and the send time. */
function notesFor(states: Map<string, PostState & { title?: string | null }>, scheduledAt: string | undefined): Notes {
  const notes: Notes = { warnings: [], scheduled: [] }
  const sendTime = scheduledAt ? new Date(scheduledAt).getTime() : NaN

  states.forEach((state) => {
    const title = `"${state.title || 'Untitled'}"`

    if (state.status === 'missing') {
      notes.warnings.push('An article in the list is neither published nor scheduled. Remove it or publish it.')
    } else if (state.status === 'scheduled') {
      const when = ukDateTimeLabel(state.goesLiveAt)

      if (Number.isNaN(sendTime)) {
        notes.warnings.push(`${title} goes live ${when}. Set "Scheduled for" to that time or later.`)
      } else if (new Date(state.goesLiveAt).getTime() > sendTime) {
        notes.warnings.push(`${title} goes live ${when}, after the send time. Remove it or move "Scheduled for".`)
      } else {
        notes.scheduled.push(`${title} goes live ${when}, before the send time.`)
      }
    }
  })

  return notes
}

export function NewsletterPostsInput(props: ArrayOfObjectsInputProps) {
  const { onChange, readOnly, value } = props
  const brand = useFormValue(['brand']) as string | undefined
  const scheduledAt = useFormValue(['scheduledAt']) as string | undefined
  const client = useClient({ apiVersion })
  const [state, setState] = useState<State>({ status: 'idle' })
  const [toAdd, setToAdd] = useState<LatestPost[]>([])
  const [notes, setNotes] = useState<Notes>(NO_NOTES)
  const dialogId = useId()

  const editorialBrand = brand && isEditorialBrandKey(brand) ? brand : null
  const until = sendTimeLabel(scheduledAt)
  const idsKey = ((value ?? []) as RefItem[]).flatMap((item) => (item._ref ? [item._ref] : [])).join(',')

  // Re-read when the list, the send time or the brand changes. Reads only: nothing is written until the editor clicks.
  useEffect(() => {
    if (!editorialBrand) {
      return
    }

    let cancelled = false
    const timer = setTimeout(() => {
      const ids = idsKey ? idsKey.split(',') : []

      Promise.all([
        fetchPostsState(client, { brand: editorialBrand, ids }),
        readOnly
          ? Promise.resolve([])
          : fetchScheduledPostsToAdd(client, { brand: editorialBrand, until: scheduledAt, exclude: ids }),
      ])
        .then(([states, scheduled]) => {
          if (!cancelled) {
            setNotes(notesFor(states, scheduledAt))
            setToAdd(scheduled)
          }
        })
        // A failed read only hides the notes; the server checks every post again before sending.
        .catch(() => {
          if (!cancelled) {
            setNotes(NO_NOTES)
            setToAdd([])
          }
        })
    }, DEBOUNCE_MS)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [client, editorialBrand, idsKey, readOnly, scheduledAt])

  const load = async () => {
    if (!editorialBrand) {
      return
    }

    setState({ status: 'loading' })

    try {
      const posts = await fetchIssueArticles(client, { brand: editorialBrand, until: scheduledAt })

      setState(posts.length > 0 ? { status: 'confirm', posts } : { status: 'error', message: `No articles ${until}.` })
    } catch {
      setState({ status: 'error', message: 'Could not read the latest articles. Try again.' })
    }
  }

  const replace = (posts: LatestPost[]) => {
    onChange(PatchEvent.from(set(postReferences(posts))))
    setState({ status: 'idle' })
  }

  const add = (post: LatestPost) => {
    onChange(PatchEvent.from([setIfMissing([]), insert(postReferences([post]), 'after', [-1])]))
  }

  const allNotes = [...notes.warnings, ...notes.scheduled]

  return (
    <Stack gap={3}>
      {props.renderDefault(props)}

      {allNotes.length > 0 && (
        <Card padding={3} radius={2} tone={notes.warnings.length > 0 ? 'caution' : 'transparent'} border>
          <Stack gap={3}>
            {allNotes.map((note) => (
              <Text key={note} size={1}>
                {note}
              </Text>
            ))}
          </Stack>
        </Card>
      )}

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

      {!readOnly && toAdd.length > 0 && (
        <Card padding={3} radius={2} border>
          <Stack gap={3}>
            <Text size={1} weight="medium">
              Scheduled to go live before the send time
            </Text>
            <NewsletterPostList
              posts={toAdd}
              numbered={false}
              action={(post) => <Button icon={AddIcon} mode="ghost" text="Add" onClick={() => add(post)} />}
            />
          </Stack>
        </Card>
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
              <Text size={1}>
                Replace the articles with these {state.posts.length}, {until}:
              </Text>
              <NewsletterPostList posts={state.posts} />
            </Stack>
          </Box>
        </Dialog>
      )}
    </Stack>
  )
}
