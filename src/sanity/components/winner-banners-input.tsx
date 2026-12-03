import { CloseIcon } from '@sanity/icons/Close'
import { UploadIcon } from '@sanity/icons/Upload'
import { Box, Button, Card, Dialog, Flex, Grid, Select, Stack, Text } from '@sanity/ui'
import { type DragEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type ArrayOfObjectsInputProps, type FormPatch, set, useClient } from 'sanity'

import { categoryGroupLabel, winnerName } from '@/lib/award-category'
import { apiVersion } from '@/sanity/env'

/**
 * Input for an awards edition's Winners. Adds a "Bulk upload banners" button above the default array input. The dialog
 * shows one category group's winners as slots; the editor drops many banner files at once and drags each onto its
 * winner (or clicks a file, then a slot). Apply uploads the assigned files and sets every banner in one patch (one undo
 * step), on the draft. Nothing is matched automatically: the editor decides every pair, so file names do not matter.
 */

type WinnerItem = {
  _key: string
  categoryGroup?: string
  category?: { _ref?: string }
  company?: { _ref?: string }
  people?: string[]
  displayName?: string
  banner?: { asset?: { _ref?: string } }
}

type Meta = { titles: Map<string, string>; urls: Map<string, string> }
type TrayFile = { id: string; file: File; url: string }

const META_QUERY = `{
  "docs": *[_id in $ids]{_id, title},
  "assets": *[_id in $assetIds]{_id, url}
}`
const TRAY_MIME = 'application/x-winner-banner'

const groupKey = (group?: string) => group?.trim().toLowerCase() ?? ''

export function WinnerBannersInput(props: ArrayOfObjectsInputProps) {
  const [open, setOpen] = useState(false)
  const winners = (props.value ?? []) as WinnerItem[]

  return (
    <Stack gap={2}>
      {!props.readOnly && winners.length > 0 && (
        <Flex justify="flex-end">
          <Button
            icon={UploadIcon}
            mode="ghost"
            fontSize={1}
            padding={2}
            text="Bulk upload banners"
            onClick={() => setOpen(true)}
          />
        </Flex>
      )}
      {open && <BulkBannersDialog winners={winners} onChange={props.onChange} onClose={() => setOpen(false)} />}
      {props.renderDefault(props)}
    </Stack>
  )
}

function BulkBannersDialog({
  winners,
  onChange,
  onClose,
}: {
  winners: WinnerItem[]
  onChange: ArrayOfObjectsInputProps['onChange']
  onClose: () => void
}) {
  const client = useClient({ apiVersion })
  // Drafts over published: a category or company may not be published yet.
  const drafts = useMemo(() => client.withConfig({ perspective: 'drafts', useCdn: false }), [client])
  const [meta, setMeta] = useState<Meta | null>(null)
  const [tray, setTray] = useState<TrayFile[]>([])
  // Winner _key -> tray file id.
  const [assigned, setAssigned] = useState<Map<string, string>>(new Map())
  const [selected, setSelected] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const trayRef = useRef(tray)

  // Groups in the order they first appear, as on the site.
  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; winners: WinnerItem[] }>()

    for (const winner of winners) {
      const key = groupKey(winner.categoryGroup)
      const group = map.get(key) ?? {
        key,
        label: key ? categoryGroupLabel(winner.categoryGroup!.trim()) : 'No category group',
        winners: [],
      }
      group.winners.push(winner)
      map.set(key, group)
    }

    return [...map.values()]
  }, [winners])
  const [groupId, setGroupId] = useState(() => groups[0]?.key ?? '')
  const group = groups.find((g) => g.key === groupId) ?? groups[0]

  useEffect(() => {
    const ids = [...new Set(winners.flatMap((w) => [w.category?._ref, w.company?._ref]).filter(Boolean))]
    const assetIds = [...new Set(winners.map((w) => w.banner?.asset?._ref).filter(Boolean))]
    let cancelled = false

    drafts
      .fetch<{ docs: { _id: string; title?: string }[]; assets: { _id: string; url?: string }[] }>(META_QUERY, {
        ids,
        assetIds,
      })
      .then(({ docs, assets }) => {
        if (!cancelled) {
          setMeta({
            titles: new Map(docs.filter((d) => d.title).map((d) => [d._id, d.title!])),
            urls: new Map(assets.filter((a) => a.url).map((a) => [a._id, a.url!])),
          })
        }
      })
      .catch(() => !cancelled && setMeta({ titles: new Map(), urls: new Map() }))

    return () => {
      cancelled = true
    }
  }, [drafts, winners])

  useEffect(() => {
    trayRef.current = tray
  }, [tray])

  // Free the previews when the dialog closes.
  useEffect(() => () => trayRef.current.forEach((item) => URL.revokeObjectURL(item.url)), [])

  const addFiles = useCallback((files: FileList | File[]) => {
    const items = [...files]
      .filter((file) => file.type.startsWith('image/'))
      .map((file) => ({ id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))
    setTray((current) => [...current, ...items])

    return items
  }, [])

  const assign = (winnerKey: string, fileId: string) => {
    setAssigned((current) => {
      const next = new Map([...current].filter(([, id]) => id !== fileId))
      next.set(winnerKey, fileId)

      return next
    })
    setSelected(null)
  }

  const unassign = (winnerKey: string) =>
    setAssigned((current) => {
      const next = new Map(current)
      next.delete(winnerKey)

      return next
    })

  const discard = (fileId: string) => {
    setTray((current) => current.filter((item) => item.id !== fileId))
    setSelected((current) => (current === fileId ? null : current))
  }

  const dropOnSlot = (event: DragEvent, winnerKey: string) => {
    event.preventDefault()
    const fileId = event.dataTransfer.getData(TRAY_MIME)

    if (fileId) {
      assign(winnerKey, fileId)

      return
    }

    // Files straight from Finder: the first goes on this slot, any others wait in the tray.
    const [first] = addFiles(event.dataTransfer.files)

    if (first) {
      assign(winnerKey, first.id)
    }
  }

  const label = (winner: WinnerItem) => {
    const company = winner.company?._ref ? meta?.titles.get(winner.company._ref) : undefined

    return {
      category: (winner.category?._ref && meta?.titles.get(winner.category._ref)) || 'No category',
      name: winnerName({ people: winner.people, displayName: winner.displayName, company: { title: company } }) ?? '—',
    }
  }

  const fileById = new Map(tray.map((item) => [item.id, item]))
  const assignedIds = new Set(assigned.values())
  const waiting = tray.filter((item) => !assignedIds.has(item.id))
  const pairs = [...assigned].filter(([, id]) => fileById.has(id))

  const apply = async () => {
    setError(null)
    setProgress({ done: 0, total: pairs.length })
    const patches: FormPatch[] = []

    try {
      for (const [winnerKey, fileId] of pairs) {
        const { file } = fileById.get(fileId)!
        const asset = await client.assets.upload('image', file, { filename: file.name })
        patches.push(set({ _type: 'image', asset: { _type: 'reference', _ref: asset._id } }, [{ _key: winnerKey }, 'banner']))
        setProgress({ done: patches.length, total: pairs.length })
      }
    } catch (err) {
      setProgress(null)
      setError(`Upload failed, no banner was changed. ${err instanceof Error ? err.message : ''}`.trim())

      return
    }

    onChange(patches)
    onClose()
  }

  const busy = progress !== null

  return (
    <Dialog
      id="winner-banners-bulk-upload"
      header="Bulk upload winner banners"
      width={3}
      onClose={busy ? undefined : onClose}
      footer={
        <Flex justify="space-between" align="center" padding={3} gap={3}>
          <Text size={1} muted>
            {progress
              ? `Uploading ${progress.done} of ${progress.total}…`
              : `${pairs.length} banner${pairs.length === 1 ? '' : 's'} ready. Changes go to the draft; publish to show them.`}
          </Text>
          <Flex gap={2}>
            <Button mode="ghost" text="Cancel" disabled={busy} onClick={onClose} />
            <Button
              tone="primary"
              text={pairs.length ? `Apply ${pairs.length}` : 'Apply'}
              disabled={busy || pairs.length === 0}
              loading={busy}
              onClick={apply}
            />
          </Flex>
        </Flex>
      }
    >
      <Stack gap={4} padding={4}>
        <Flex gap={3} align="center">
          <Text size={1} weight="medium">
            Category group
          </Text>
          <Box flex={1}>
            <Select value={group?.key} disabled={busy} onChange={(event) => setGroupId(event.currentTarget.value)}>
              {groups.map((g) => {
                const done = g.winners.filter((w) => assigned.has(w._key) || w.banner?.asset?._ref).length

                return (
                  <option key={g.key} value={g.key}>
                    {`${g.label} (${done} of ${g.winners.length} with banner)`}
                  </option>
                )
              })}
            </Select>
          </Box>
        </Flex>

        <Card
          border
          radius={2}
          padding={3}
          tone="transparent"
          style={{ borderStyle: 'dashed' }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            const fileId = event.dataTransfer.getData(TRAY_MIME)
            const winnerKey = fileId && [...assigned].find(([, id]) => id === fileId)?.[0]

            if (winnerKey) {
              unassign(winnerKey)
            } else if (!fileId) {
              addFiles(event.dataTransfer.files)
            }
          }}
        >
          <Stack gap={3}>
            <Flex justify="space-between" align="center" gap={3}>
              <Text size={1} muted>
                {waiting.length
                  ? 'Drag each banner onto its winner below, or click a banner and then its winner.'
                  : 'Drop banner images here, or drop one straight onto a winner below.'}
              </Text>
              <Button
                icon={UploadIcon}
                mode="ghost"
                fontSize={1}
                padding={2}
                text="Choose files"
                disabled={busy}
                onClick={() => fileInput.current?.click()}
              />
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  if (event.currentTarget.files) {
                    addFiles(event.currentTarget.files)
                  }
                  event.currentTarget.value = ''
                }}
              />
            </Flex>
            {waiting.length > 0 && (
              <Flex gap={2} wrap="wrap">
                {waiting.map((item) => (
                  <Card
                    key={item.id}
                    radius={2}
                    border
                    tone={selected === item.id ? 'primary' : 'default'}
                    padding={1}
                    draggable={!busy}
                    onDragStart={(event) => event.dataTransfer.setData(TRAY_MIME, item.id)}
                    onClick={() => setSelected((current) => (current === item.id ? null : item.id))}
                    style={{ cursor: 'grab', position: 'relative', width: 160 }}
                    title={item.file.name}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.url} alt={item.file.name} style={{ display: 'block', width: '100%' }} />
                    <Box style={{ position: 'absolute', top: 2, right: 2 }}>
                      <Button
                        icon={CloseIcon}
                        mode="bleed"
                        fontSize={1}
                        padding={1}
                        aria-label="Remove file"
                        onClick={(event) => {
                          event.stopPropagation()
                          discard(item.id)
                        }}
                      />
                    </Box>
                  </Card>
                ))}
              </Flex>
            )}
          </Stack>
        </Card>

        <Grid gridTemplateColumns={[1, 2, 3]} gap={3}>
          {group?.winners.map((winner) => {
            const file = fileById.get(assigned.get(winner._key) ?? '')
            const current = winner.banner?.asset?._ref ? meta?.urls.get(winner.banner.asset._ref) : undefined
            const { category, name } = label(winner)

            return (
              <Card
                key={winner._key}
                radius={2}
                border
                tone={file ? 'positive' : selected ? 'primary' : 'default'}
                padding={2}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => !busy && dropOnSlot(event, winner._key)}
                onClick={() => selected && !busy && assign(winner._key, selected)}
                style={{ cursor: selected ? 'copy' : 'default' }}
              >
                <Stack gap={2}>
                  <Card
                    radius={1}
                    tone="transparent"
                    style={{ position: 'relative', aspectRatio: '970 / 440', overflow: 'hidden' }}
                    draggable={Boolean(file) && !busy}
                    onDragStart={(event) => file && event.dataTransfer.setData(TRAY_MIME, file.id)}
                  >
                    {file || current ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={file?.url ?? `${current}?w=480`}
                        alt=""
                        style={{ width: '100%', height: '100%', objectFit: 'contain', opacity: file ? 1 : 0.6 }}
                      />
                    ) : (
                      <Flex align="center" justify="center" height="fill">
                        <Text size={1} muted>
                          Drop banner here
                        </Text>
                      </Flex>
                    )}
                    {file && (
                      <Box style={{ position: 'absolute', top: 2, right: 2 }}>
                        <Button
                          icon={CloseIcon}
                          mode="bleed"
                          fontSize={1}
                          padding={1}
                          aria-label="Take the banner off this winner"
                          disabled={busy}
                          onClick={(event) => {
                            event.stopPropagation()
                            unassign(winner._key)
                          }}
                        />
                      </Box>
                    )}
                  </Card>
                  <Stack gap={1}>
                    <Text size={1} weight="medium">
                      {name}
                    </Text>
                    <Text size={1} muted>
                      {category}
                    </Text>
                    {current && (
                      <Text size={0} muted>
                        {file ? 'Replaces the current banner' : 'Has a banner'}
                      </Text>
                    )}
                  </Stack>
                </Stack>
              </Card>
            )
          })}
        </Grid>

        {error && (
          <Card tone="critical" padding={3} radius={2}>
            <Text size={1}>{error}</Text>
          </Card>
        )}
      </Stack>
    </Dialog>
  )
}
