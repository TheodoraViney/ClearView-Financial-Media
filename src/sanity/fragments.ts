// GROQ projection fragments shared by the queries in ./queries.ts.
// Explicit fields only, never `...`: a spread leaks every stored field, drafts-only data included, into the page payload.

/** An image object: the asset reference for toImage, the editor's crop and hotspot, and alt text: the field's own, else the media library's. */
export const IMAGE = /* groq */ `
  asset,
  hotspot,
  crop,
  "alt": coalesce(alt, asset->altText)
`

/** The `seo` object of a routable document, as every page query projects it (`"seo": seo{ ${SEO} }`). */
export const SEO = /* groq */ `
  title,
  description,
  "image": image{ ${IMAGE} },
  canonical,
  noIndex
`

/**
 * A page's own text and image for its metadata when its SEO fields are empty: the standfirst and image of an opening
 * Hero with image, else the intro of a top-level Page heading or Editorial Board block.
 */
export const PAGE_SEO_FALLBACK = /* groq */ `
  "heroText": coalesce(
    blocks[_type == "imageHero"][0].standfirst,
    pt::text(blocks[_type == "pageHero"][0].intro),
    pt::text(blocks[_type == "editorialBoardBlock"][0].intro)
  ),
  "heroImage": blocks[_type == "imageHero"][0].image{ ${IMAGE} }
`

/**
 * One member of a post's body field (`content`, `contentAfter`): the Portable Text member as stored, plus the image
 * alt fallback and the video file URL. An infographic sends only what the page shows: its generation metadata is
 * left out of the page, though it stays readable to anyone through the public dataset API.
 */
export const ARTICLE_BODY = /* groq */ `
  _type != "infographic" => { ... },
  _type == "infographic" => { _key, _type, eyebrow, title, description, wide, narrow },
  _type == "image" => { "alt": coalesce(alt, asset->altText) },
  _type == "videoFile" => { "url": asset->url, "mimeType": asset->mimeType }
`

/**
 * A person as every people list shows them (awards judges, event speakers and chairs, agenda speakers, research
 * contributors): name, job title, first company, photo and biography, read by `toPerson` (person-view.ts).
 */
export const PERSON = /* groq */ `
  _id,
  title,
  jobTitle,
  "company": companies[0]->title,
  "photo": photo{ ${IMAGE} },
  bio[]{ ${ARTICLE_BODY} }
`

/** Brand settings → Advertising: one GAM unit code per position and page type (AD_POSITIONS in src/lib/gam.ts). */
export const ADVERTISING = /* groq */ `
  advertising{
    top{ home, other },
    side{ home, other },
    publications{ home },
    article{ other },
    banner3{ home },
    banner4{ home },
    awardsWinners{ home, other }
  }
`

/**
 * A linkField value without its label (`withLabel: false`). `internal` is dereferenced to what resolveHref needs and
 * nothing more; `hub` is the listing key (awards, events or research).
 */
export const LINK_TARGET = /* groq */ `
  kind,
  external,
  hub,
  internal->{
    _type,
    "slug": slug.current,
    brand,
    brands
  }
`

/** A linkField value with its label. */
export const LINK = /* groq */ `
  label,
  ${LINK_TARGET}
`

/**
 * The Brand settings titles of a post's brands, so a card's publication label follows a rename in Sanity.
 * `^` is the post. Matched on the key, like the shell query; read with brandTitleIn() in src/sanity/brand-title.ts.
 */
export const BRAND_TITLES = /* groq */ `
  "brandTitles": *[_type == "brand" && key.current in ^.brands]{ "key": key.current, title }
`

/** A post as a card in a listing. The category labels the card on the publication homes ("category | date"). */
export const POST_CARD = /* groq */ `
  _id,
  title,
  "slug": slug.current,
  brands,
  ${BRAND_TITLES},
  publishedAt,
  excerpt,
  "image": image{ ${IMAGE} },
  "category": category->{ title, "slug": slug.current }
`

/**
 * A post as a News in Brief row: the card plus its main topic (the row's label; the category when
 * a post has none) and its brief. An empty brief shows the card's `excerpt` (standfirst) instead.
 */
export const POST_BRIEF = /* groq */ `
  ${POST_CARD},
  "topic": primaryTopic->{ title },
  briefText
`

/**
 * The fill of a post list block: the brand's latest posts for the empty places, picks excluded. `field` is the
 * block's picks array (`^` is the block), `extra` an added condition such as the block's category (`"true"` for none). The slice is a
 * literal maximum; the adapter cuts it to the block's count. The picks are coalesced: the Studio unsets an emptied
 * array, and `_id in null` is null, which would drop every post. Generic with `as const` so a query built with it
 * keeps its literal type: defineQuery() looks the result type up by the exact string.
 */
export const postListFill = <F extends string, M extends number, E extends string>(field: F, max: M, extra: E) =>
  /* groq */ `
  *[
    _type == "post"
    && defined(slug.current)
    && $brand in brands
    && ${extra}
    && !(_id in coalesce(^.${field}[]._ref, []))
  ] | order(publishedAt desc)[0...${max}]
` as const

/**
 * A post in the brand's post index (POST_INDEX_QUERY, src/sanity/post-index.ts): every field the automatic post lists
 * read (POST_CARD, POST_BRIEF, ARTICLE_CARD and the Explore item's `_type`), plus what their fill filters test:
 * the category reference and whether the post has a sponsor.
 */
export const INDEX_POST = /* groq */ `
  _type,
  ${POST_CARD},
  "categoryId": category._ref,
  "topic": primaryTopic->{ title, "slug": slug.current },
  briefText,
  "sponsored": defined(sponsor)
`

/** A post as an article page card (Recommended, Most read): its main topic labels it. */
export const ARTICLE_CARD = /* groq */ `
  _id,
  title,
  "slug": slug.current,
  brands,
  publishedAt,
  "image": image{ ${IMAGE} },
  "topic": primaryTopic->{ title, "slug": slug.current }
`

/** A post in the Categories page list: the article card plus its category (the card label) and standfirst (the featured story). */
export const LISTING_CARD = /* groq */ `
  ${ARTICLE_CARD},
  excerpt,
  "category": category->{ title, "slug": slug.current }
`

// Pick filters: a picked post shows only while it still runs on the page brand (its brands can change after picking);
// on ClearView every editorial post qualifies, as in its fills. Records of other types (Explore awards, events,
// research) carry no brand and pass. Unpublished or deleted picks dereference to null and drop out here as well.
// Exported for the Studio panel, which dereferences picks the same way.
export const BRAND_POST_PICK = /* groq */ `[$brand in @->brands]`
export const ANY_EDITORIAL_POST_PICK = /* groq */ `[$brand == "clearview" || $brand in @->brands]`
export const BRAND_ITEM_PICK = /* groq */ `[@->_type != "post" || $brand in @->brands]`

// The fill queries below are exported (`*_FILL`) for the Studio "Shown automatically now" panel
// (src/sanity/components/auto-fill-picks-input.tsx), which runs them with the same `$brand` / `$today` and the block as
// `^`, so Studio and site share one source of truth.

// Picks first; `latest` fills the remaining places. `^` is the topStories block, so picks are excluded.
// The Studio unsets an emptied array, and `_id in null` is null, which would drop every post: hence the coalesce.
// On ClearView every editorial post qualifies: post.brands never holds the clearview key.
export const TOP_STORIES_FILL = /* groq */ `*[
    _type == "post"
    && defined(slug.current)
    && ($brand == "clearview" || $brand in brands)
    && !(_id in coalesce(^.slides[]._ref, []))
    && !(_id in coalesce(^.articles[]._ref, []))
  ] | order(publishedAt desc)[0...6]`

// `label` ("Top Stories") shows on the publication homes only; ClearView leaves it unset.
// The fill (TOP_STORIES_FILL) is not projected here: the block derives it from the brand's post index
// (src/sanity/post-index.ts), so the page's cache entry carries no tag of the whole post type. `pickIds` are the raw
// picks the fill skips, resolved or not, as the fill query skips them.
const TOP_STORIES = /* groq */ `
  linkLabel,
  label,
  "slides": slides${ANY_EDITORIAL_POST_PICK}->{ ${POST_CARD} },
  "articles": articles${ANY_EDITORIAL_POST_PICK}->{ ${POST_CARD} },
  "pickIds": [...coalesce(slides[]._ref, []), ...coalesce(articles[]._ref, [])]
`

// Exactly four hand-picked posts, no fill. No brand filter here: the block runs on ClearView, where every
// editorial post qualifies (the Studio limits picks to the page's brand), and unpublished or deleted
// picks dereference to null, which the adapter drops.
const FEATURED_STORIES = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  "posts": posts[]->{ ${POST_CARD} }
`

// The Company Engagement page's current slug (the id is COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID in
// src/lib/company-engagement.ts): company profiles live under it, at /{slug}/{company}. Joined into the queries that
// build company links, so the result carries the page document and expires with it when the slug changes.
export const COMPANY_ENGAGEMENT_SLUG = /* groq */ `
  *[_type == "page" && _id == "page-company-engagement" && brand == "clearview"][0].slug.current
`

/**
 * A post as the Sponsored content block shows it: the card, its sponsor company and the Company Engagement page's slug,
 * which build the "Company Profile" link (/{engagement}/{slug}); the logo is optional. `hasSponsor` is the raw
 * reference, the block's rule; `sponsor` is null when the company is unpublished.
 */
export const SPONSORED_POST = /* groq */ `
  ${POST_CARD},
  "hasSponsor": defined(sponsor),
  "sponsor": sponsor->{
    title,
    "slug": slug.current,
    "logo": logo{ ${IMAGE} }
  },
  "companyEngagementSlug": ${COMPANY_ENGAGEMENT_SLUG}
`

// One hand-picked post (`pick`), else the page brand's latest sponsored post, which comes from the brand's post index
// (src/sanity/post-index.ts) so the page's cache entry carries no tag of the whole post type. A pick shows only while
// it is published, has a slug, still has a sponsor and runs on the page brand (every editorial brand on ClearView); the
// block checks that (sponsoredPick) and renders nothing otherwise, without falling back to the latest.
const SPONSORED_CONTENT = /* groq */ `
  label,
  profileLabel,
  "hasPick": defined(post._ref),
  "pick": post->{ ${SPONSORED_POST} }
`

// Editorial figures, not counted from data. The icon is a fixed-list key the adapter validates.
const STATS_BAR = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  items[]{ _key, icon, value, label }
`

// Every visible string, the validation messages included, comes from the CMS.
// `interestKey`: the brand pop-up's interest with the same Brevo attribute, which a tick on this option pre-ticks in the
// pop-up. The id is subscribeModalDocumentId($brand); the attribute name itself never reaches the page.
const NEWSLETTER_SIGNUP = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  body,
  preferencesLabel,
  options[]{
    _key,
    label,
    defaultChecked,
    "interestKey": *[_type == "subscribeModal" && _id == "subscribe-modal-" + $brand][0].interests[attribute.name == ^.attribute.name][0]._key
  },
  emailPlaceholder,
  buttonLabel,
  invalidEmailMessage,
  noOptionMessage,
  image{ ${IMAGE} }
`

const PUBLICATIONS = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  body,
  cards[]{
    _key,
    brand,
    "brandTitle": *[_type == "brand" && key.current == ^.brand][0].title,
    description,
    image{ ${IMAGE} },
    linkLabel
  }
`

// News Analysis and News in Brief: picks, then the brand's latest posts of the block's category.
// Picks dereference through BRAND_POST_PICK: a post taken off the page brand after picking drops out.
const POST_LIST = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  link{ ${LINK} }
`

/** News Analysis fill: the brand's latest posts of the block's category. */
export const POST_LIST_FILL = postListFill('posts', 6, 'defined(^.category._ref) && category._ref == ^.category._ref')

/** News in Brief fill: the brand's latest posts, any category. */
export const POST_BRIEFS_FILL = postListFill('posts', 6, 'true')

// The post list blocks below project their picks only. Their fills (the `*_FILL` queries, which the Studio panel still
// runs) are derived from the brand's post index (src/sanity/post-index.ts), so the page's cache entry carries no tag of
// the whole post type. `pickIds` are the raw picks the fill skips, `categoryId` the block's category reference.
const POST_CARDS = /* groq */ `
  ${POST_LIST},
  "category": category->{ title, "slug": slug.current },
  "categoryId": category._ref,
  "posts": posts${BRAND_POST_PICK}->{ ${POST_CARD} },
  "pickIds": coalesce(posts[]._ref, [])
` as const

const POST_BRIEFS = /* groq */ `
  ${POST_LIST},
  count,
  "posts": posts${BRAND_POST_PICK}->{ ${POST_BRIEF} },
  "pickIds": coalesce(posts[]._ref, [])
` as const

/** Weekly Roundup fill: the brand's latest posts. */
export const WEEKLY_ROUNDUP_FILL = postListFill('posts', 8, 'true')

// Static card copy plus four posts: picks, then the brand's latest. The edition date is the last Friday, from `$today` in the adapter.
const WEEKLY_ROUNDUP = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  label,
  title,
  summary,
  button{ ${LINK} },
  listLabel,
  "posts": posts${BRAND_POST_PICK}->{ ${POST_CARD} },
  "pickIds": coalesce(posts[]._ref, [])
` as const

const PAGE_HERO = /* groq */ `
  showBreadcrumb,
  breadcrumbHomeLabel,
  breadcrumbLabel,
  title,
  intro
`

// The record listing block's labels (RECORD_LISTING_COPY_KEYS in src/lib/record-listing-copy.ts). Its records are not
// here: only the shared listings route fetches them (SHARED_LISTINGS_PAGE_QUERY), for the tab its path opens.
const RECORD_LISTING = /* groq */ `
  awardsTabLabel,
  eventsTabLabel,
  researchTabLabel,
  regionFilterLabel,
  yearFilterLabel,
  statusFilterLabel,
  allRegionsLabel,
  allYearsLabel,
  allStatusesLabel,
  upcomingEventLabel,
  pastEventLabel,
  locationFallbackLabel,
  dateFallbackLabel,
  opensLabel,
  researchTypeLabel,
  resultsCountText,
  resultsRangeText,
  emptyAwardNoun,
  emptyEventNoun,
  emptyResearchNoun,
  awardPluralNoun,
  eventPluralNoun,
  researchPluralNoun,
  emptyAwardsHeading,
  emptyEventsHeading,
  emptyResearchHeading,
  emptyText,
  emptyButtonLabel,
  previousLabel,
  nextLabel
`

// The Company Engagement page's blocks: their labels only. The companies and the records that name them are not here:
// only the Company Engagement route fetches them (COMPANY_ENGAGEMENT_QUERY), once for every block.
const COMPANY_FILTERS = /* groq */ `
  searchLabel,
  searchPlaceholder,
  clearFiltersLabel,
  selectedLabel,
  activityFilterLabel,
  activityAllLabel,
  awardsActivityLabel,
  forumsActivityLabel,
  researchActivityLabel,
  contributedActivityLabel,
  yearFilterLabel,
  yearAllLabel
`

const COMPANY_DIRECTORY = /* groq */ `
  summaryDefaultText,
  summaryText,
  summaryFiltersText,
  summarySearchText,
  ctaLabel,
  noResultsText,
  clearFiltersLabel,
  previousLabel,
  nextLabel
`

const COMPANY_AWARDS = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  intro,
  winnerLabel,
  awardsSponsorLabel,
  charityPartnerLabel,
  metaLabel,
  ctaLabel,
  previousLabel,
  nextLabel
`

const COMPANY_EVENTS = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  intro,
  sponsorLabel,
  techDemoLabel,
  metaLabel,
  ctaLabel,
  emptyBadges,
  emptyText,
  previousLabel,
  nextLabel
`

const COMPANY_SPONSORED_CONTENT = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  intro,
  sponsoredGroupLabel,
  sponsoredMetaLabel,
  sponsoredCtaLabel,
  contributedGroupLabel,
  contributedMetaLabel,
  contributedCtaLabel,
  previousLabel,
  nextLabel
`

// The articles list block's labels (CATEGORIES_LABEL_KEYS in src/lib/categories.ts). Its posts and filter options are
// not here: only the Categories route fetches them (CATEGORIES_PAGE_QUERY, CATEGORIES_LATEST_QUERY).
const ARTICLE_LISTING = /* groq */ `
  topicsLabel,
  allTopicsLabel,
  regionsLabel,
  allRegionsLabel,
  sortLabel,
  sortLatestLabel,
  sortOldestLabel,
  selectedLabel,
  clearFiltersLabel,
  emptyStateText,
  readArticleLabel,
  previousLabel,
  nextLabel,
  topicHintLabel,
  archiveNoteText,
  archiveNoteButtonLabel
`

// Related topics: the editor's categories and topics in order; unpublished ones dereference to null and drop out.
const RELATED_TOPICS = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  "items": items[defined(@->slug.current)]->{ _id, _type, title, "slug": slug.current }
`

// adminLabel is CMS-only and deliberately not projected.
const MAIN_COLUMN_BLOCKS = /* groq */ `
  _type == "topStories" => { ${TOP_STORIES} },
  _type == "sponsoredContent" => { ${SPONSORED_CONTENT} },
  _type == "postCards" => { ${POST_CARDS} },
  _type == "postBriefs" => { ${POST_BRIEFS} },
  _type == "weeklyRoundup" => { ${WEEKLY_ROUNDUP} },
  _type == "publications" => { ${PUBLICATIONS} },
  _type == "pageHero" => { ${PAGE_HERO} },
  _type == "recordListing" => { ${RECORD_LISTING} },
  _type == "articleListing" => { ${ARTICLE_LISTING} },
  _type == "relatedTopics" => { ${RELATED_TOPICS} }
` as const

// What the adapter needs to build an item's title and meta line. Shared records carry no brand.
const HIGHLIGHT_ITEM = /* groq */ `
  _id,
  _type,
  "slug": slug.current,
  title,
  category,
  nominationsClosingDate,
  startDate,
  endDate,
  hideDateTime,
  country,
  publishedAt
`

// The fill tiers of the awards, events and research sources, shared by the highlights block and the Explore cards, as
// `select()` branches on the `source` field. `^` is the block or card: its picks (`items`) are excluded.
// Each tier fetches the most a block can show per source (HIGHLIGHTS_ITEM_MAX in the schema: awards 5 `[0...5]`, events 4
// `[0...4]`, research 3 `[0...3]`); the adapter cuts to the block's count.
// Each tier is its own sub-query, concatenated in tier order with an array spread `...` (not an object spread); the tier
// conditions are disjoint, and the adapter dedupes against the picks and keeps the first ones up to the count.
// The tiers only order the fill; the adapter picks the meta line from the record's own dates.
// Shared records have no brand field, so every brand gets the same group-wide lists.
// `$today` is the UK calendar date passed in by the page, so the cached result changes once a day instead of `now()` defeating the cache.
// GROQ comparisons with null are null, and `!null` is null too, so "not open" is spelt `!(defined(x) && x >= $today)`.
// For the same reason the picks are coalesced: the Studio unsets `items` when the last pick is removed.
// Research runs newest first; GROQ sorts null first in desc, so an undated resource is pushed to the end.
// Research also skips the report a highlights promo row already shows (an Explore card has no promo).
export const RECORD_FILL_BRANCHES = /* groq */ `
  source == "awards" => [
    ...*[
      _type == "awardsProgramme"
      && nominationsClosingDate >= $today
      && !(_id in coalesce(^.items[]._ref, []))
    ] | order(nominationsClosingDate asc)[0...5]{ ${HIGHLIGHT_ITEM} },
    ...*[
      _type == "awardsProgramme"
      && !(defined(nominationsClosingDate) && nominationsClosingDate >= $today)
      && startDate >= $today
      && !(_id in coalesce(^.items[]._ref, []))
    ] | order(startDate asc)[0...5]{ ${HIGHLIGHT_ITEM} },
    ...*[
      _type == "awardsProgramme"
      && !(defined(nominationsClosingDate) && nominationsClosingDate >= $today)
      && startDate < $today
      && !(_id in coalesce(^.items[]._ref, []))
    ] | order(startDate desc)[0...5]{ ${HIGHLIGHT_ITEM} }
  ],
  source == "events" => [
    ...*[
      _type == "conferenceEvent"
      && coalesce(endDate, startDate) >= $today
      && !(_id in coalesce(^.items[]._ref, []))
    ] | order(startDate asc)[0...4]{ ${HIGHLIGHT_ITEM} },
    ...*[
      _type == "conferenceEvent"
      && coalesce(endDate, startDate) < $today
      && !(_id in coalesce(^.items[]._ref, []))
    ] | order(startDate desc)[0...4]{ ${HIGHLIGHT_ITEM} }
  ],
  source == "research" => *[
    _type == "resource"
    && category == "research"
    && !(_id in coalesce(^.items[]._ref, []))
    && _id != coalesce(^.promo.resource._ref, "")
  ] | order(defined(publishedAt) desc, publishedAt desc, legacyWpId desc)[0...3]{ ${HIGHLIGHT_ITEM} }
`

// Picks first; `fill` holds the records for the empty places (RECORD_FILL_BRANCHES), on every brand.
// `count` is optional: empty keeps the ClearView counts (HIGHLIGHTS_DEFAULT_COUNT in the schema).
const HIGHLIGHTS = /* groq */ `
  source,
  layout,
  count,
  heading,
  deadlineLabel,
  "items": items[]->{ ${HIGHLIGHT_ITEM} },
  "fill": select(${RECORD_FILL_BRANCHES}),
  button{ ${LINK} },
  promo{
    resource->{
      title,
      "slug": slug.current,
      "downloadThumbnail": downloadThumbnail{ ${IMAGE} },
      gateEnabled
    },
    title,
    description,
    "image": image{ ${IMAGE} },
    link{ ${LINK_TARGET} }
  }
`

// Awards Winners carries only its heading: its banner unit comes from Brand settings. Most read (mostReadSidebar) has
// nothing to project: the block loads the brand's Most read document itself (MOST_READ_QUERY).
const ASIDE_BLOCKS = /* groq */ `
  _type == "highlights" => { ${HIGHLIGHTS} },
  _type == "awardsWinners" => { heading[]{ _key, style, children[]{ _key, text } } }
`

// Picks (a sponsor set after picking is flagged, and the adapter drops it), then the brand's newest unsponsored posts:
// the last seven days first, older ones after, so the block stays full while posts exist. `$today` keeps it cacheable.
/** Top Picks fill tiers: unsponsored posts of the last seven days, then older ones. */
export const TOP_PICKS_FILL_RECENT = postListFill(
  'posts',
  6,
  '!defined(sponsor) && dateTime(publishedAt) >= dateTime($today + "T00:00:00Z") - 60*60*24*7',
)
export const TOP_PICKS_FILL_OLDER = postListFill(
  'posts',
  6,
  '!defined(sponsor) && dateTime(publishedAt) < dateTime($today + "T00:00:00Z") - 60*60*24*7',
)

const TOP_PICKS = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  link{ ${LINK} },
  "posts": posts${BRAND_POST_PICK}->{ ${POST_CARD}, "sponsored": defined(sponsor) },
  "pickIds": coalesce(posts[]._ref, [])
` as const

// One Explore card: picks, then the fill of its source. `^` is the card. Posts come from the card's category on the
// page brand; awards, events and research run the same tiers as the highlights block (RECORD_FILL_BRANCHES).
const EXPLORE_ITEM = /* groq */ `
  _type == "post" => { _type, ${POST_CARD} },
  _type != "post" => { ${HIGHLIGHT_ITEM} }
`

/** Explore card fill for the posts source: the brand's latest posts of the card's category. */
export const EXPLORE_POSTS_FILL = postListFill('items', 6, 'defined(^.category._ref) && category._ref == ^.category._ref')

const EXPLORE_GRID = /* groq */ `
  cards[]{
    _key,
    heading[]{ _key, style, children[]{ _key, text } },
    icon,
    source,
    count,
    deadlineLabel,
    button{ ${LINK} },
    "items": items${BRAND_ITEM_PICK}->{ ${EXPLORE_ITEM} },
    // The posts source's fill (EXPLORE_POSTS_FILL) comes from the brand's post index (src/sanity/post-index.ts).
    "categoryId": category._ref,
    "pickIds": coalesce(items[]._ref, []),
    "fill": select(${RECORD_FILL_BRANCHES})
  }
` as const

// Landing page blocks (Sponsorship). Headings as the other blocks; every visible string is projected.
const IMAGE_HERO = /* groq */ `
  layout,
  breadcrumbHomeLabel,
  breadcrumbLabel,
  eyebrow,
  heading[]{ _key, style, children[]{ _key, text } },
  standfirst,
  button{ ${LINK} },
  image{ ${IMAGE} }
`

const NUMBERED_LIST = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  items[]{ _key, title, description }
`

// The background is decorative: no alt is projected, the section renders alt="".
const BENEFIT_PANEL = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  image{ asset, hotspot, crop },
  items[]{ _key, title, description }
`

const OPPORTUNITY_CARDS = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  cards[]{ _key, icon, label, heading, copy, benefits, link{ ${LINK} } }
`

// About page blocks. Headings as the other blocks; every visible string is projected.
const COVERAGE_LIST = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  text,
  listHeading[]{ _key, style, children[]{ _key, text } },
  items[]{ _key, icon, title, description[]{ ${ARTICLE_BODY} } }
`

// The editorial brands' Brand settings logos (every brand but the group), ordered in the adapter.
const PUBLICATION_LOGOS = /* groq */ `
  "publications": *[_type == "brand" && key.current != "clearview" && defined(logo.asset)]{
    "key": key.current,
    title,
    "logo": logo{ ${IMAGE} }
  }
`

const RECORD_NETWORK = /* groq */ `
  recordImage{ ${IMAGE} },
  recordHeading[]{ _key, style, children[]{ _key, text } },
  recordText[]{ ${ARTICLE_BODY} },
  statement,
  networkHeading[]{ _key, style, children[]{ _key, text } },
  networkText[]{ ${ARTICLE_BODY} },
  quote[]{ ${ARTICLE_BODY} },
  quoteCaption,
  ${PUBLICATION_LOGOS}
`

// Legal pages (privacy, terms, cookies): every visible string is projected; the body as stored.
const LEGAL_TEXT = /* groq */ `
  breadcrumbHomeLabel,
  breadcrumbLabel,
  title,
  intro,
  tocLabel,
  body
`

// The Editorial Board page: its header copy, and the board's regions and people from the one Editorial Board document
// (EDITORIAL_BOARD_ID in src/brands.ts), shared by every brand, in their stored order.
const EDITORIAL_BOARD_BLOCK = /* groq */ `
  breadcrumbHomeLabel,
  breadcrumbLabel,
  title,
  intro,
  "regions": *[_type == "editorialBoard" && _id == "editorial-board"][0].regions[]{
    _key,
    name,
    "people": people[]->{ ${PERSON} }
  }
`

const ENQUIRY_FORM = /* groq */ `
  anchorId,
  heading[]{ _key, style, children[]{ _key, text } },
  firstNameLabel,
  lastNameLabel,
  emailLabel,
  companyLabel,
  jobTitleLabel,
  messageLabel,
  consentText,
  privacyLinkLabel,
  privacyLink{ ${LINK_TARGET} },
  consentError,
  submitLabel,
  requiredMessage,
  invalidEmailMessage,
  sendErrorMessage,
  successMessage,
  returnLabel
`

// The Contact page form: page head, image and every form string; the privacy link resolves like the pop-up's.
// The contact form's copy, shared by the Contact form and the Contact form panel.
const CONTACT_FORM_COPY = /* groq */ `
  firstNameLabel,
  lastNameLabel,
  jobTitleLabel,
  companyLabel,
  emailLabel,
  phoneLabel,
  messageLabel,
  optionalMarker,
  consentText,
  privacyLinkLabel,
  privacyLink{ ${LINK_TARGET} },
  submitLabel,
  firstNameError,
  lastNameError,
  jobTitleError,
  companyError,
  emailMissingError,
  emailInvalidError,
  messageError,
  consentError,
  sendErrorMessage,
  successMessage,
  returnLabel
`

const CONTACT_FORM = /* groq */ `
  breadcrumbHomeLabel,
  breadcrumbLabel,
  heading[]{ _key, style, children[]{ _key, text } },
  standfirst,
  image{ ${IMAGE} },
  ${CONTACT_FORM_COPY}
`

const CONTACT_PANEL = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  text,
  successText,
  ${CONTACT_FORM_COPY}
`

const SUBSCRIBE_BANNER = /* groq */ `
  heading[]{ _key, style, children[]{ _key, text } },
  description,
  buttonLabel,
  cta{ ${LINK} }
`

/**
 * A brand's subscribe pop-up: copy, interests without their Brevo attributes, and the privacy link target. The
 * Brevo names never reach the page; the server reads them from the document.
 */
export const SUBSCRIBE_MODAL = /* groq */ `
  title,
  description,
  firstNameLabel,
  lastNameLabel,
  emailLabel,
  emailPlaceholder,
  companyLabel,
  jobTitleLabel,
  countryLabel,
  countryPlaceholder,
  industryLabel,
  industryPlaceholder,
  requiredMarker,
  interestsLegend,
  interests[]{ _key, label, locked, defaultChecked },
  consentText,
  privacyLinkLabel,
  privacyLink{ ${LINK_TARGET} },
  submitLabel,
  firstNameError,
  lastNameError,
  emailMissingError,
  emailInvalidError,
  companyError,
  jobTitleError,
  countryError,
  industryError,
  consentError,
  noPublicationError,
  genericError,
  successTitle,
  successText,
  closeLabel
`

/** One member of a page's `blocks[]`. Use as `blocks[]{ _key, _type, ${BLOCKS_PROJECTION} }`. */
export const BLOCKS_PROJECTION = /* groq */ `
  _type == "topStories" => { ${TOP_STORIES} },
  _type == "publications" => { ${PUBLICATIONS} },
  _type == "highlights" => { ${HIGHLIGHTS} },
  _type == "featuredStories" => { ${FEATURED_STORIES} },
  _type == "statsBar" => { ${STATS_BAR} },
  _type == "newsletterSignup" => { ${NEWSLETTER_SIGNUP} },
  _type == "sponsoredContent" => { ${SPONSORED_CONTENT} },
  _type == "postCards" => { ${POST_CARDS} },
  _type == "postBriefs" => { ${POST_BRIEFS} },
  _type == "weeklyRoundup" => { ${WEEKLY_ROUNDUP} },
  _type == "topPicks" => { ${TOP_PICKS} },
  _type == "exploreGrid" => { ${EXPLORE_GRID} },
  _type == "subscribeBanner" => { ${SUBSCRIBE_BANNER} },
  _type == "imageHero" => { ${IMAGE_HERO} },
  _type == "numberedList" => { ${NUMBERED_LIST} },
  _type == "benefitPanel" => { ${BENEFIT_PANEL} },
  _type == "opportunityCards" => { ${OPPORTUNITY_CARDS} },
  _type == "coverageList" => { ${COVERAGE_LIST} },
  _type == "recordNetwork" => { ${RECORD_NETWORK} },
  _type == "enquiryForm" => { ${ENQUIRY_FORM} },
  _type == "contactForm" => { ${CONTACT_FORM} },
  _type == "contactPanel" => { ${CONTACT_PANEL} },
  _type == "legalText" => { ${LEGAL_TEXT} },
  _type == "editorialBoardBlock" => { ${EDITORIAL_BOARD_BLOCK} },
  // The Company Engagement page: its heading and its lists.
  _type == "pageHero" => { ${PAGE_HERO} },
  _type == "companyFilters" => { ${COMPANY_FILTERS} },
  _type == "companyDirectory" => { ${COMPANY_DIRECTORY} },
  _type == "companyAwards" => { ${COMPANY_AWARDS} },
  _type == "companyEvents" => { ${COMPANY_EVENTS} },
  _type == "companySponsoredContent" => { ${COMPANY_SPONSORED_CONTENT} },
  // The shared listings page: its list, full width under the Two columns block.
  _type == "recordListing" => { ${RECORD_LISTING} },
  _type == "splitLayout" => {
    "main": main[]{ _key, _type, ${MAIN_COLUMN_BLOCKS} },
    "aside": aside[]{ _key, _type, ${ASIDE_BLOCKS} }
  }
` as const

// One edition in the award category page's sidebar: its own fields and its programme, for the one-per-programme rule.
// The status still reads the dates when `hideDateTime` is set; only the date in the meta line is left out.
export const OTHER_AWARDS_EDITION = /* groq */ `
  _id, title, "slug": slug.current, "programmeId": programme._ref,
  startDate, endDate, hideDateTime, country, nominationsOpeningDate, nominationsClosingDate,
  publicAnnouncement
`

// The award category page's sidebar: upcoming editions of other programmes (`$programme` is the page's programme
// slug), in the highlights awards order (RECORD_FILL_BRANCHES): open or upcoming nominations by closing date, then
// ceremonies ahead by date. Past editions are left out. The adapter keeps one edition per programme and derives the
// status from the dates with the same `$today` (cachedUkToday), so the list and its labels change once a day.
// The Studio panel "Shown automatically now" runs it too (src/sanity/auto-fill.ts).
export const OTHER_AWARDS_FILL = /* groq */ `
  [
    ...*[
      _type == "awardsProgramme"
      && nominationsClosingDate >= $today
      && coalesce(programme->slug.current, "") != $programme
    ] | order(nominationsClosingDate asc)[0...12]{ ${OTHER_AWARDS_EDITION} },
    ...*[
      _type == "awardsProgramme"
      && !(defined(nominationsClosingDate) && nominationsClosingDate >= $today)
      && startDate >= $today
      && coalesce(programme->slug.current, "") != $programme
    ] | order(startDate asc)[0...12]{ ${OTHER_AWARDS_EDITION} }
  ]
`

// The awards programme page's "Other awards programmes" rail list (design v1.11): every edition of every programme and
// publication whose nominations close today or later, closing soonest first, without the page's own edition
// (`$editionId`). No limit: the page lists them all. The adapter (openProgrammeEditions) puts the editor's pins first.
// `$today` is the UK date (cachedUkToday), so the list changes once a day.
// The Studio panel "Shown automatically now" runs it too (src/sanity/auto-fill.ts).
export const OPEN_AWARDS_FILL = /* groq */ `
  *[
    _type == "awardsProgramme"
    && defined(slug.current)
    && nominationsClosingDate >= $today
    && _id != $editionId
  ] | order(nominationsClosingDate asc){ ${OTHER_AWARDS_EDITION} }
`

// One event in the event page's "Related events" sidebar: what its row shows (title, date unless hidden, venue).
export const RELATED_EVENT = /* groq */ `
  _id, title, "slug": slug.current, startDate, endDate, hideDateTime, "venue": venue->title
`

// The event page's "Related events" fill: other conference events, upcoming ones first by start date (an event is
// upcoming until its last day passes, as on the page), then past ones, latest first. `$eventId` is the page's event.
// Each tier fetches the list's size plus the most picks it can skip (RELATED_EVENTS_COUNT twice); the adapter skips
// the picked events and keeps the first ones. `$today` is the UK date (cachedUkToday), so the list changes once a day.
// The Studio panel "Shown automatically now" runs it too (src/sanity/auto-fill.ts).
export const RELATED_EVENTS_FILL = /* groq */ `
  [
    ...*[
      _type == "conferenceEvent"
      && defined(slug.current)
      && _id != $eventId
      && coalesce(endDate, startDate) >= $today
    ] | order(startDate asc)[0...6]{ ${RELATED_EVENT} },
    ...*[
      _type == "conferenceEvent"
      && defined(slug.current)
      && _id != $eventId
      && !(coalesce(endDate, startDate) >= $today)
    ] | order(startDate desc)[0...6]{ ${RELATED_EVENT} }
  ]
`

/** A report in the research report page's "Related research" list. */
export const RELATED_RESEARCH = /* groq */ `
  _id,
  _type,
  title,
  "slug": slug.current,
  publishedAt,
  "downloadThumbnail": downloadThumbnail{ ${IMAGE} }
`

// The research report page's "Related research" fill: research reports newest first, in the Research listing's order
// (undated ones last). It does not leave out the page's own report: the adapter (relatedResearchItems in
// src/lib/research-report.ts) skips it and the picked ones, so the query is the same on every report page and in the
// Studio panel "Shown automatically now" (src/sanity/auto-fill.ts). It fetches the list's size plus the most it can
// skip: RELATED_RESEARCH_COUNT picks and the page's own report (3 + 3 + 1).
export const RELATED_RESEARCH_FILL = /* groq */ `
  *[
    _type == "resource"
    && category == "research"
    && defined(slug.current)
  ] | order(defined(publishedAt) desc, publishedAt desc, legacyWpId desc)[0...7]{ ${RELATED_RESEARCH} }
`

// For a filter or projection on a company document (the inner query's `^`): whether it has a public partner
// profile at /{engagement}/{slug}: some awards edition, conference event or post references it. Venue, sponsor, winner,
// technology demonstrator and charity partner all count, as do posts on any brand that name it as their sponsor or
// contributor; person and resource references do not. There is no manual flag. Used by the profile route (COMPANY_PROFILE_IDS_QUERY), the
// company directory (the Company Engagement page), and by any card that links a company (only link when this holds, or the link 404s).
export const COMPANY_HAS_PROFILE = /* groq */ `
  count(*[_type in ["awardsProgramme", "conferenceEvent", "post"] && references(^._id)]) > 0
`
