import { stegaClean } from 'next-sanity'

import { Button } from '@/components/ui/Button'
import { cx } from '@/components/ui/cx'
import { Dropdown } from '@/components/ui/Dropdown'
import { EmptyState } from '@/components/ui/EmptyState'
import Form from '@/components/ui/Form.client'
import { ListingCard } from '@/components/ui/ListingCard'
import { Pagination } from '@/components/ui/Pagination'
import { ResearchCard } from '@/components/ui/ResearchCard'
import { StickyBar } from '@/components/ui/StickyBar.client'
import { TabLinks } from '@/components/ui/TabLinks'
import type { RecordListingView } from '@/lib/shared-listings'

// Screen-reader-only text. Visible copy comes from the CMS.
const TABS_LABEL = 'Listings'
const FILTERS_LABEL = 'Filter records'
const PAGINATION_LABEL = 'Listing pages'
// Shown only without JavaScript, where a change does not submit by itself. Kept in code: editors never need to change it.
const SUBMIT_LABEL = 'Apply filters'
// The announced count while the results summary's labels are empty.
const countText = (tab: string, count: number) =>
  count === 0 ? `${tab}: no records match these filters` : `${tab}: ${count} ${count === 1 ? 'record' : 'records'}`

/**
 * The awards, events and research lists of the shared listings page (Claude Design wb-g-shared-listings v1.2), full
 * page width under the Two columns block that holds the page heading and the Side banner: the Awards | Forums & Summits
 * | Research tabs (links to each listing), the filter bar, the results summary, then the page's records as a grid of
 * cards or the empty state, and the pagination under a rule. Awards and events show ListingCard (listing-card), research
 * ResearchCard (related-research-card: the cover frame, then "Research | date" over the title).
 * The filter bar sticks under the site header at every breakpoint and takes a rule and shadow while stuck; its
 * dropdowns have no visible label (the accessible name stays) and submit on change (a GET form, so they work without
 * JavaScript through the submit button shown then): four columns, gap 32 from the header breakpoint and 16 from md;
 * two columns, gap 12, below, the Status filter across both.
 * The grid goes 2, 3 and 4 a row at list widths of 420, 760 and 1100 (`@listing-*`), gap 32.
 * Centred at the page width; side padding 16 / 32 / 64; 32 / 40 above the tabs, 64 / 96 under the list. All visible
 * text is CMS copy from the view (src/sanity/shared-listings-view.ts).
 */
export function RecordListing({ view }: { view: RecordListingView }) {
  const tabLabel = view.tabs.find((tab) => tab.current)?.label ?? ''
  const { filters } = view
  // The URL state the dropdown inputs reflect (see DropdownDisclosure).
  const syncKey = filters.fields.map((field) => `${field.name}=${field.selected ?? ''}`).join('&')
  const announced = view.summary || view.empty?.heading || countText(stegaClean(tabLabel), view.total)

  return (
    <div className="mx-auto flex w-full max-w-page min-w-0 flex-col px-gutter pt-8 pb-16 md:pt-10 header:px-16 header:pb-24">
      <TabLinks items={view.tabs} label={TABS_LABEL} />

      {filters.fields.length > 0 && (
        <StickyBar
          label={FILTERS_LABEL}
          className="sticky top-header z-20 -mx-gutter bg-white px-gutter py-4 transition-shadow duration-180 ease-out data-stuck:shadow-filter-bar md:pt-6 header:-mx-16 header:px-16 noscript:static"
        >
          <Form action={filters.action} scroll={false} prefetch={false}>
            <div className="grid grid-cols-2 items-end gap-3 md:grid-cols-4 md:gap-4 header:gap-8 noscript:items-start">
              {filters.fields.map((field) => (
                <Dropdown
                  key={field.name}
                  id={`filter-${field.name}`}
                  name={field.name}
                  label={field.label}
                  hideLabel
                  // Arrow keys browse the options; Enter, Space, a click or closing the panel applies the choice.
                  submitOn="confirm"
                  options={[
                    { value: '', label: field.allLabel, selected: field.selected === null },
                    ...field.options.map((option) => ({ ...option, selected: option.value === field.selected })),
                  ]}
                  syncKey={syncKey}
                  className={cx(field.name === 'status' && 'max-md:col-span-2')}
                />
              ))}
            </div>
            <div className="mt-4 hidden noscript:block">
              <Button type="submit">{SUBMIT_LABEL}</Button>
            </div>
          </Form>
        </StickyBar>
      )}

      <section
        aria-labelledby="listing-results-heading"
        className={cx('@container flex min-w-0 flex-col gap-5', filters.fields.length > 0 ? 'mt-4 md:mt-6' : 'mt-8 md:mt-10')}
      >
        <h2 id="listing-results-heading" className="sr-only">
          {tabLabel}
        </h2>
        <p aria-live="polite" className={view.summary && !view.empty ? 'text-caption leading-none text-grey' : 'sr-only'}>
          {announced}
        </p>
        {view.empty ? (
          <EmptyState
            variant="plain"
            titleAs="h3"
            title={view.empty.heading}
            text={view.empty.text}
            action={
              <Button href={view.empty.button.href} variant="outline-accent-tint" className="px-5">
                {view.empty.button.label}
              </Button>
            }
          />
        ) : (
          <>
            <ul className="grid grid-cols-1 gap-8 @listing-2:grid-cols-2 @listing-3:grid-cols-3 @listing-4:grid-cols-4">
              {view.rows.map((row) =>
                view.imageKind === 'cover' ? (
                  <li key={row.key} className="flex min-w-0 flex-col">
                    <ResearchCard
                      href={row.href}
                      title={row.title}
                      titleAs="h3"
                      cover={row.image}
                      meta={[
                        ...(row.typeLabel ? [row.typeLabel] : []),
                        ...(row.date
                          ? [
                              row.dateTime ? (
                                <time key="date" dateTime={row.dateTime}>
                                  {row.date}
                                </time>
                              ) : (
                                row.date
                              ),
                            ]
                          : []),
                      ]}
                    />
                  </li>
                ) : (
                  <li key={row.key} className="flex min-w-0">
                    <ListingCard
                      href={row.href}
                      title={row.title}
                      ariaLabel={row.ariaLabel}
                      location={row.location}
                      date={row.date}
                      status={row.status}
                      image={row.image}
                    />
                  </li>
                ),
              )}
            </ul>
            {view.pagination.pages.length > 1 && (
              <div className="mt-5 border-t border-border pt-6">
                <Pagination
                  pages={view.pagination.pages}
                  previousHref={view.pagination.previousHref}
                  nextHref={view.pagination.nextHref}
                  previousLabel={view.pagination.previousLabel}
                  nextLabel={view.pagination.nextLabel}
                  label={PAGINATION_LABEL}
                  size="touch"
                  strongCurrent
                />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  )
}
