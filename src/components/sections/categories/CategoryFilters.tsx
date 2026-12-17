import { Button } from '@/components/ui/Button'
import { cx } from '@/components/ui/cx'
import { Dropdown } from '@/components/ui/Dropdown'
import Form from '@/components/ui/Form.client'
import { StickyBar } from '@/components/ui/StickyBar.client'
import type { CategoriesLabels } from '@/lib/categories'
import { type ArticleListingView, CATEGORIES_PATH, categoriesHref } from '@/lib/categories'

import { FILTER_BAR_ID } from './layout'
import { TopicsFilterHint } from './TopicHint.client'

// Filter links lead to noindex views with the base list as canonical. Crawlers that walk every combination re-read the
// list from Sanity for each one, so they are asked not to follow them.
export const FILTER_LINK_REL = 'nofollow'

// A clear link back to the unfiltered list stays followable.
const filterLinkRel = (href: string) => (href === CATEGORIES_PATH ? undefined : FILTER_LINK_REL)

/**
 * Topics (multi), Geographical focus (multi) and Date sort: a GET form to the list. Its fields are the URL state
 * (`topic`, `region`, `sort`, the current `category` as a hidden field); `page` is left out, so a change goes back to
 * page 1. With JavaScript a change submits at once and `next/form` navigates client-side without scrolling; without
 * it the panels show open and the submit button (shown only then) applies the choice.
 *
 * Design v1.3: a white bar under the page heading that sticks under the site header at every breakpoint and takes a
 * rule and shadow while stuck (180ms ease-out); without JavaScript it stays in the flow, as its panels open in it.
 * Below md a two-column grid, gap 12: Topics across both, then Geographical focus and Date sort side by side; from
 * md one wrapping row, the sort pushed right. While no topic is selected the Topics filter carries the hint.
 */
export function CategoryFilters({
  filters,
  state,
  labels,
  className,
}: {
  filters: ArticleListingView['filters']
  state: ArticleListingView['state']
  labels: CategoriesLabels
  className?: string
}) {
  const syncKey = categoriesHref(state)

  return (
    <StickyBar
      id={FILTER_BAR_ID}
      label="Filter articles"
      className={cx(
        'sticky top-header z-20 bg-white pt-5 pb-3 transition-shadow duration-180 ease-out data-stuck:shadow-filter-bar md:pt-6 md:pb-4 noscript:static',
        className,
      )}
    >
      <Form
        action={CATEGORIES_PATH}
        scroll={false}
        prefetch={false}
        className="grid grid-cols-2 items-end gap-3 md:flex md:flex-wrap md:justify-between md:gap-x-6 md:gap-y-4 noscript:items-start"
      >
        {state.category && <input type="hidden" name="category" value={state.category} />}
        <div className="contents md:flex md:w-auto md:min-w-0 md:flex-wrap md:items-end md:gap-4 noscript:items-start">
          <TopicsFilterHint
            label={labels.topicHintLabel}
            show={state.topics.length === 0}
            className="col-span-2 min-w-0 md:w-55 md:shrink-0"
          >
            <Dropdown
              id="filter-topics"
              name="topic"
              multiple
              label={labels.topicsLabel}
              allLabel={labels.allTopicsLabel}
              selectedLabel={labels.selectedLabel}
              clear={{ label: labels.clearFiltersLabel, href: filters.allTopicsHref, rel: filterLinkRel(filters.allTopicsHref) }}
              options={filters.topics.map((option) => ({ value: option.slug, label: option.title, selected: option.selected }))}
              syncKey={syncKey}
            />
          </TopicsFilterHint>
          <Dropdown
            id="filter-regions"
            name="region"
            multiple
            label={labels.regionsLabel}
            allLabel={labels.allRegionsLabel}
            selectedLabel={labels.selectedLabel}
            clear={{ label: labels.clearFiltersLabel, href: filters.allRegionsHref, rel: filterLinkRel(filters.allRegionsHref) }}
            options={filters.regions.map((option) => ({
              value: option.slug,
              label: option.title,
              selected: option.selected,
              disabled: option.disabled,
            }))}
            syncKey={syncKey}
            className="md:w-55 md:shrink-0"
          />
        </div>
        <Dropdown
          id="filter-sort"
          name="sort"
          label={labels.sortLabel}
          options={[
            { value: 'latest', label: labels.sortLatestLabel, selected: state.sort === 'latest' },
            { value: 'oldest', label: labels.sortOldestLabel, selected: state.sort === 'oldest' },
          ]}
          syncKey={syncKey}
          className="md:w-35 md:shrink-0"
        />
        {/* Only without JavaScript, where a change does not submit by itself. Kept in code: editors never need to change it. */}
        <div className="col-span-2 hidden w-full noscript:block">
          <Button type="submit">Filter articles</Button>
        </div>
      </Form>
    </StickyBar>
  )
}
