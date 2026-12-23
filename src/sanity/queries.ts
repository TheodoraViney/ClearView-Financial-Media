import { defineQuery } from 'next-sanity'

import {
  ADVERTISING,
  ARTICLE_BODY,
  ARTICLE_CARD,
  BLOCKS_PROJECTION,
  COMPANY_ENGAGEMENT_SLUG,
  COMPANY_HAS_PROFILE,
  IMAGE,
  INDEX_POST,
  LINK,
  LINK_TARGET,
  LISTING_CARD,
  OPEN_AWARDS_FILL,
  OTHER_AWARDS_EDITION,
  OTHER_AWARDS_FILL,
  PAGE_SEO_FALLBACK,
  PERSON,
  RELATED_EVENT,
  RELATED_EVENTS_FILL,
  RELATED_RESEARCH,
  RELATED_RESEARCH_FILL,
  SEO,
  SPONSORED_POST,
  SUBSCRIBE_MODAL,
} from './fragments'

// The site shell: the brand's header and footer documents, its Brand settings and its subscribe pop-up, in one round
// trip. Those ids derive from $brand (headerDocumentId / footerDocumentId / brandDocumentId /
// subscribeModalDocumentId), and the Brand settings match is also checked against $brand.
// navLink stores its visible text in `label`, so its link has no label of its own (LINK_TARGET).
// The brand's ad unit codes ride along, so a page reads them from the layout's cache entry (fetchShell).
export const SHELL_QUERY = defineQuery(`
  {
    "header": *[_id == $headerId && _type in ["clearviewHeader", "publicationHeader"]][0]{
      _type,
      navigation[]{
        _key,
        _type,
        label,
        link{ ${LINK_TARGET} },
        openInNewTab,
        links[]{ _key, _type, label, link{ ${LINK_TARGET} }, openInNewTab }
      },
      searchPlaceholder,
      searchLabels,
      subscribeLabel,
      subscribe{ ${LINK} }
    },
    "footer": *[_id == $footerId && _type in ["clearviewFooter", "publicationFooter"]][0]{
      _type,
      description,
      publisherLine,
      columns[]{
        _key,
        title,
        links[]{ _key, label, link{ ${LINK_TARGET} }, openInNewTab }
      },
      socialHeading,
      social[]{ _key, name, url, icon{ asset->{ url } } },
      copyright,
      cookieSettingsLabel
    },
    "brand": *[_type == "brand" && _id == $brandId && key.current == $brand][0]{
      title,
      seoSiteName,
      seoDescription,
      "seoImage": seoImage{ ${IMAGE} },
      "favicon": favicon{ asset },
      xHandle,
      socialProfiles,
      logo{ "alt": asset->altText, asset->{ url, metadata{ dimensions{ width, height } } } },
      footerLogo{ "alt": asset->altText, asset->{ url, metadata{ dimensions{ width, height } } } },
      ${ADVERTISING}
    },
    // The publication header's brand switcher: the other brands' Brand settings, one per fixed brand id.
    "otherBrands": *[_type == "brand" && key.current != $brand && _id == "brand-" + key.current]{
      "key": key.current,
      title,
      domain,
      logo{ "alt": asset->altText, asset->{ url, metadata{ dimensions{ width, height } } } }
    },
    "subscribeModal": *[_id == $subscribeModalId && _type == "subscribeModal"][0]{ ${SUBSCRIBE_MODAL} }
  }
`)

// The home page's three block lists, rendered around Banner 3 and Banner 4.
export const HOME_PAGE_QUERY = defineQuery(`
  *[_type == "page" && brand == $brand && slug.current == "home"][0]{
    _id,
    title,
    "seo": seo{ ${SEO} },
    blocks[]{ _key, _type, ${BLOCKS_PROJECTION} },
    blocksMiddle[]{ _key, _type, ${BLOCKS_PROJECTION} },
    blocksBottom[]{ _key, _type, ${BLOCKS_PROJECTION} }
  }
`)

export const PAGE_QUERY = defineQuery(`
  *[_type == "page" && slug.current == $slug && brand == $brand][0]{
    _id,
    title,
    "seo": seo{ ${SEO} },
    ${PAGE_SEO_FALLBACK},
    blocks[]{ _key, _type, ${BLOCKS_PROJECTION} }
  }
`)

// The home page, the Categories page and the shared listings page have routes of their own
// (src/app/sites/[brand]/categories, /events-category and /resource-categories). "research" is the former Research
// page of the editorial brands: the proxy redirects /research to the ClearView research listing, so a page with that
// slug is never served. The Company Engagement page is served at its slug by the same route, but renders per request
// (its lists read the query string), so it is not prerendered.
export const PAGE_SLUGS_QUERY = defineQuery(`
  *[
    _type == "page"
    && brand == $brand
    && defined(slug.current)
    && !(slug.current in ["home", "categories", "research", "shared-listings"])
    && _id != "page-company-engagement"
  ]{
    "slug": slug.current
  }
`)

// The article page.
// The body is two Portable Text fields, the text before and after the article banner (ARTICLE_BODY).
// Recommended: the editor's picks on this brand (`picks`, reordered by `recommendedIds` in the adapter), then the latest
// posts of the same category for the empty places, which the page derives from the brand's post index
// (recommendedFill in src/sanity/post-index.ts). The picks dereference (`->`) rather than filter the post type, so this
// entry carries the tags of its own documents only and a publish of another post does not expire it. The Studio unsets
// an emptied array, hence the coalesce.
export const POST_QUERY = defineQuery(`
  *[_type == "post" && slug.current == $slug && $brand in brands][0]{
    _id,
    _updatedAt,
    title,
    "slug": slug.current,
    brands,
    publishedAt,
    "seo": seo{ ${SEO} },
    excerpt,
    "keyTakeaways": keyTakeaways{ title, facts[]{ _key, label, value }, source },
    "image": image{ ${IMAGE}, credit },
    "category": category->{ title, "slug": slug.current },
    "categoryId": category._ref,
    "primaryTopic": primaryTopic->{ title, "slug": slug.current },
    "secondaryTopics": secondaryTopics[]->{ title, "slug": slug.current },
    "region": region->{ title, "slug": slug.current },
    "author": author->{ name, jobTitle, city, bio, "photo": photo{ ${IMAGE} } },
    content[]{ ${ARTICLE_BODY} },
    contentAfter[]{ ${ARTICLE_BODY} },
    "recommendedIds": coalesce(recommended[]._ref, []),
    "picks": coalesce(recommended, [])[$brand in @->brands && defined(@->slug.current)]->{ ${ARTICLE_CARD} }
  }
`)

// The stored slug of this brand's post whose slug equals $slug in any letter case ($slug lowercased). The post page
// runs it only when POST_QUERY found nothing, to redirect an address that differs from the slug in case alone.
export const POST_SLUG_ANY_CASE_QUERY = defineQuery(`
  *[_type == "post" && lower(slug.current) == $slug && $brand in brands][0].slug.current
`)

// The brand's post index: one cached result per brand that every automatic post list derives its items from
// (src/sanity/post-index.ts): the block fills on pages (Top stories, News Analysis, News in Brief, Weekly Roundup, Top
// Picks, Explore posts cards, Sponsored content) and Recommended under each article. It filters the whole post type,
// so a post publish expires it, and only it: four entries instead of one per page and article, and a new post still
// shows at once. The brand rule is Top stories' (every editorial post on ClearView); lists with the stricter
// `$brand in brands` rule re-check it in JS.
// `latest` covers the unfiltered lists, `byCategory` the category lists, each sized for a full list after its picks are
// skipped (the post-index.ts comment has the sums); `sponsored` is the brand's latest sponsored post.
export const POST_INDEX_QUERY = defineQuery(`
  {
    "latest": *[
      _type == "post"
      && defined(slug.current)
      && ($brand == "clearview" || $brand in brands)
    ] | order(publishedAt desc)[0...30]{ ${INDEX_POST} },
    "byCategory": *[_type == "category"]{
      _id,
      "posts": *[
        _type == "post"
        && defined(slug.current)
        && ($brand == "clearview" || $brand in brands)
        && category._ref == ^._id
      ] | order(publishedAt desc)[0...10]{ ${INDEX_POST} }
    }[count(posts) > 0],
    "sponsored": *[
      _type == "post"
      && defined(slug.current)
      && defined(sponsor)
      && ($brand == "clearview" || $brand in brands)
    ] | order(publishedAt desc)[0]{ ${SPONSORED_POST} }
  }
`)

// The brand's article page labels and share rail networks (`$id` from articlePageDocumentId). Missing until seeded:
// the page falls back to the design texts in src/lib/article-copy.ts and shows only the copy link button.
// Article page and Most read bodies take their id param, so POST_PAGE_DRAFT_QUERY can hold both without a clash.
const articlePageDocument = <const Id extends string>(id: Id) =>
  `*[_type == "articlePage" && _id == ${id}][0]{
    recommendedHeading,
    breadcrumbHomeLabel,
    shareLabel,
    copyLinkLabel,
    linkCopiedLabel,
    readTimeSuffix,
    imageCreditPrefix,
    shareRailLabel,
    embedConsentText,
    embedConsentButton,
    "shareLinks": coalesce(shareLinks[]{ _key, label, url, icon{ asset->{ url } } }, [])
  }` as const

export const ARTICLE_PAGE_QUERY = defineQuery(`
  ${articlePageDocument('$id')}
`)

// The brand's Most read picks (`$id` from mostReadDocumentId), 0 to 5. Dereferenced (`->`) through a brand filter, so
// only posts of this brand resolve and the entry carries the tags of its own documents, not of the whole post type;
// the adapter restores the editor's order from `ids`. The Studio unsets an emptied array, hence the
// coalesce. The places left empty come from the auto source (src/sanity/most-read.ts).
const mostReadDocument = <const Id extends string>(id: Id) =>
  `*[_type == "mostRead" && _id == ${id}][0]{
    title,
    "ids": coalesce(posts[]._ref, []),
    "posts": coalesce(posts, [])[$brand in @->brands && defined(@->slug.current)]->{ ${ARTICLE_CARD} }
  }` as const

export const MOST_READ_QUERY = defineQuery(`
  ${mostReadDocument('$id')}
`)

// Most read's measured source: the brand's posts among `$slugs` (the most viewed in GA4, ranked by the caller). No
// post is left out here: the adapter drops the article being read, so the result is one per brand, not per post.
export const MOST_READ_VIEWED_QUERY = defineQuery(`
  *[
    _type == "post"
    && $brand in brands
    && slug.current in $slugs
  ]{ ${ARTICLE_CARD} }
`)

// Most read's fallback source: the brand's latest posts. `$limit` covers a full list after the adapter drops the
// article being read and the editor's picks from it.
export const MOST_READ_LATEST_QUERY = defineQuery(`
  *[
    _type == "post"
    && $brand in brands
    && defined(slug.current)
  ] | order(publishedAt desc)[0...$limit]{ ${ARTICLE_CARD} }
`)

// The post page in draft mode, where every read goes to the uncached API on each Live event: the reader queries above in
// one round trip, built from the same bodies. Params: $brand, $slug, $articlePageId, $mostReadId, $limit, $slugs.
export const POST_PAGE_DRAFT_QUERY = defineQuery(`
  {
    "post": ${POST_QUERY},
    "copy": ${articlePageDocument('$articlePageId')},
    "mostRead": ${mostReadDocument('$mostReadId')},
    "mostReadLatest": ${MOST_READ_LATEST_QUERY},
    "mostReadViewed": ${MOST_READ_VIEWED_QUERY},
    "index": ${POST_INDEX_QUERY}
  }
`)

// Most read on a ClearView page (the research report sidebar): ClearView runs no posts of its own, so the posts of the
// editorial publications (`$brands`: EDITORIAL_BRAND_KEYS): the most viewed among `$slugs`, then the latest.
export const MOST_READ_GROUP_VIEWED_QUERY = defineQuery(`
  *[
    _type == "post"
    && slug.current in $slugs
    && count(brands[@ in $brands]) > 0
  ]{ ${ARTICLE_CARD} }
`)

// The group fallback: the editorial publications' latest posts, as the ClearView Top stories fill.
export const MOST_READ_GROUP_LATEST_QUERY = defineQuery(`
  *[
    _type == "post"
    && defined(slug.current)
    && count(brands[@ in $brands]) > 0
  ] | order(publishedAt desc)[0...$limit]{ ${ARTICLE_CARD} }
`)

// The Categories page (`$id` from categoriesPageDocumentId), built from blocks, and its filter options. Topics and
// regions are the ones with at least one post on this brand, alphabetical, each with the categories of those posts so a
// category view lists only the options it has posts for; categories are all of them, as links to the list come from
// articles and Related topics. The page resolves URL slugs against these lists, so the list query takes ids only.
export const CATEGORIES_PAGE_QUERY = defineQuery(`
  {
    "page": *[_type == "page" && _id == $id && brand == $brand][0]{
      _id,
      title,
      "seo": seo{ ${SEO} },
      blocks[]{ _key, _type, ${BLOCKS_PROJECTION} }
    },
    "topics": *[
      _type == "topic"
      && defined(slug.current)
      && count(*[
        _type == "post"
        && $brand in brands
        && defined(slug.current)
        && (primaryTopic._ref == ^._id || ^._id in secondaryTopics[]._ref)
      ]) > 0
    ] | order(title asc){
      _id,
      title,
      "slug": slug.current,
      description,
      "categoryIds": array::unique(*[
        _type == "post"
        && $brand in brands
        && defined(slug.current)
        && (primaryTopic._ref == ^._id || ^._id in secondaryTopics[]._ref)
      ].category._ref)
    },
    "regions": *[_type == "region" && defined(slug.current)] | order(title asc){
      _id,
      title,
      "slug": slug.current,
      "hasPosts": count(*[
        _type == "post"
        && $brand in brands
        && defined(slug.current)
        && region._ref == ^._id
      ]) > 0,
      "categoryIds": array::unique(*[
        _type == "post"
        && $brand in brands
        && defined(slug.current)
        && region._ref == ^._id
      ].category._ref)
    },
    "categories": *[_type == "category" && defined(slug.current)] | order(title asc){
      _id,
      title,
      "slug": slug.current,
      description
    }
  }
`)

// The Categories page list: the brand's posts matching the filters, and the page's slice of them. Filters are ids
// resolved from the URL by the page, always passed (an empty array or "" means no filter), never built into the query
// string. A topic matches the main or a secondary topic.
// Two queries because order() takes no parameter; the oldest order is the exact reverse of the latest, `_id` breaking
// ties.
const CATEGORIES_FILTER = /* groq */ `
  _type == "post"
  && $brand in brands
  && defined(slug.current)
  && (count($topicIds) == 0 || primaryTopic._ref in $topicIds || count(secondaryTopics[_ref in $topicIds]) > 0)
  && (count($regionIds) == 0 || region._ref in $regionIds)
  && ($categoryId == "" || category._ref == $categoryId)
`

// The list's size alone, the same for either sort, so a page past the end is refused without fetching its slice.
export const CATEGORIES_TOTAL_QUERY = defineQuery(`
  count(*[${CATEGORIES_FILTER}])
`)

export const CATEGORIES_LATEST_QUERY = defineQuery(`
  {
    "total": count(*[${CATEGORIES_FILTER}]),
    "items": *[${CATEGORIES_FILTER}] | order(publishedAt desc, _id desc)[$start...$end]{ ${LISTING_CARD} }
  }
`)

export const CATEGORIES_OLDEST_QUERY = defineQuery(`
  {
    "total": count(*[${CATEGORIES_FILTER}]),
    "items": *[${CATEGORIES_FILTER}] | order(publishedAt asc, _id asc)[$start...$end]{ ${LISTING_CARD} }
  }
`)

// Only the newest posts prerender at build time; older ones render on first visit and are cached after that.
// Prerendering every post cost about six Sanity requests per article on each deploy.
export const RECENT_POST_SLUGS_QUERY = defineQuery(`
  *[_type == "post" && defined(slug.current) && $brand in brands]
  | order(publishedAt desc)[0...300]{
    "slug": slug.current
  }
`)

// A newsletter issue as the sending route reads it: both the published document and its draft, through the raw
// perspective with a token (server only). Posts stay references here; NEWSLETTER_EMAIL_QUERY resolves them once the
// route knows which version it sends.
export const NEWSLETTER_ISSUE_VERSIONS_QUERY = defineQuery(`
  *[_type == "newsletterIssue" && _id in [$id, $draftId]]{
    _id,
    _rev,
    brand,
    topBanner{ use, image, link },
    bottomBanner{ use, image, link },
    segment{ id, name },
    scheduledAt,
    status,
    brevoCampaignId,
    sendingStartedAt,
    sendRequestedAt,
    "postIds": posts[]._ref
  }
`)

// What the email and the Brevo campaign need: the publication's Brand settings (with its default banners and the email
// copy; an unset field hides its element) and the issue's posts. Raw ids, so `_id in $postIds` matches published posts only (a draft's id
// carries the `drafts.` prefix), and only posts that are still on the issue's brand. The caller restores the issue's
// order.
export const NEWSLETTER_EMAIL_QUERY = defineQuery(`
  {
    "brand": *[_type == "brand" && _id == $brandId && key.current == $brand][0]{
      title,
      domain,
      logo,
      "senderId": newsletter.sender.id,
      "senderEmail": newsletter.sender.email,
      "replyTo": newsletter.replyTo.email,
      "testList": newsletter.testList{ id, name },
      "subject": newsletter.subject,
      "dateFormat": newsletter.dateFormat,
      "topBanner": newsletter.topBanner{ image, link },
      "bottomBanner": newsletter.bottomBanner{ image, link },
      "copy": newsletter.copy{ featuredLabel, readFullStory, readMore, advertisementLabel, footerText, unsubscribe }
    },
    "posts": *[_type == "post" && _id in $postIds && $brand in brands]{
      _id,
      title,
      excerpt,
      "slug": slug.current,
      publishedAt,
      image
    }
  }
`)

// The issue's versions that hold a given sending lock, with their revisions, so the route releases only its own
// lock and only on the revision it read.
export const NEWSLETTER_ISSUE_LOCK_HOLDERS_QUERY = defineQuery(`
  *[_type == "newsletterIssue" && _id in [$id, $draftId] && sendingStartedAt == $lock]{ _id, _rev }
`)

// Ids of the issue's versions that exist right now, so a result write never patches a draft deleted meanwhile.
export const NEWSLETTER_ISSUE_EXISTING_IDS_QUERY = defineQuery(`
  *[_type == "newsletterIssue" && _id in [$id, $draftId]]._id
`)

// How many of the latest articles a new newsletter issue starts with (Brand settings → Newsletter). Null when unset;
// the caller falls back to DEFAULT_ARTICLES_PER_ISSUE.
export const NEWSLETTER_ARTICLES_PER_ISSUE_QUERY = defineQuery(`
  *[_type == "brand" && _id == $brandId && key.current == $brand][0].newsletter.articlesPerIssue
`)

// The latest published posts of a brand dated up to `$until` (the issue's send time; null means now), newest first,
// whether or not an earlier issue carried them. A post published ahead of its date (dated for the next morning) is
// picked by an issue that goes out after that date. Run with the published perspective, so drafts are never picked.
// Capped at 20 (the most Brand settings allow); the caller slices to its own count.
export const NEWSLETTER_LATEST_POSTS_QUERY = defineQuery(`
  *[
    _type == "post"
    && $brand in brands
    && defined(publishedAt)
    && dateTime(publishedAt) <= dateTime(coalesce($until, now()))
  ] | order(publishedAt desc)[0...20]{ _id, title, "imageRef": image.asset._ref, publishedAt }
`)

// Posts of a brand set with Schedule publish (a scheduled release, usually a single-document one: Studio's scheduled
// drafts) that go live by `$until` (an issue's send time; null means now, which matches nothing still scheduled). Each
// release's go-live time with its posts, under their published ids. Run with the raw perspective: versions are
// documents of their own and only a token can read them.
export const NEWSLETTER_SCHEDULED_POSTS_QUERY = defineQuery(`
  releases::all()[
    state == "scheduled"
    && defined(publishAt)
    && dateTime(publishAt) <= dateTime(coalesce($until, now()))
  ]{
    publishAt,
    "posts": *[_type == "post" && sanity::partOfRelease(^.name) && $brand in brands]{
      "_id": string::split(_id, ".")[2],
      title,
      "imageRef": image.asset._ref
    }
  }[count(posts) > 0]
`)

// Where an issue's posts stand: which of `$ids` are published on the brand, and when the others are scheduled to go
// live. Raw perspective, as above; `_id in $ids` then matches published documents only.
export const NEWSLETTER_POSTS_STATE_QUERY = defineQuery(`
  {
    "published": *[_type == "post" && _id in $ids && $brand in brands]._id,
    "scheduled": releases::all()[state == "scheduled" && defined(publishAt)]{
      publishAt,
      "posts": *[
        _type == "post"
        && sanity::partOfRelease(^.name)
        && $brand in brands
        && string::split(_id, ".")[2] in $ids
      ]{ "_id": string::split(_id, ".")[2], title }
    }[count(posts) > 0]
  }
`)

// The scheduled versions of an issue's posts that are not published yet, read when the email is built: the same
// fields as NEWSLETTER_EMAIL_QUERY's posts, under their published ids, with the release's go-live time.
export const NEWSLETTER_EMAIL_SCHEDULED_POSTS_QUERY = defineQuery(`
  releases::all()[state == "scheduled" && defined(publishAt)]{
    publishAt,
    "posts": *[
      _type == "post"
      && sanity::partOfRelease(^.name)
      && $brand in brands
      && string::split(_id, ".")[2] in $postIds
    ]{
      "_id": string::split(_id, ".")[2],
      title,
      excerpt,
      "slug": slug.current,
      publishedAt,
      image
    }
  }[count(posts) > 0]
`)

// The CMS side of the Algolia index (src/lib/search-index.ts): every published post, conference event, awards edition
// and resource with a slug, flattened to what cmsSearchRecord needs. Bodies come as plain text; the record keeps a
// short extract of it, for events and awards editions too, so they match on their overview and not only the title.
// The standfirst is a post's excerpt, else the record's own standfirst (resources and awards editions). Events and awards editions are pictured by their logo only, never their photographs.
const SEARCH_RECORD_PROJECTION = `
  _id,
  _type,
  _createdAt,
  title,
  "slug": slug.current,
  brands,
  "excerpt": select(_type == "post" => excerpt, standfirst),
  "author": author->name,
  "category": category->title,
  "bodyText": select(
    _type == "post" => pt::text(content),
    _type in ["resource", "conferenceEvent", "awardsProgramme"] => pt::text(body)
  ),
  publishedAt,
  startDate,
  endDate,
  hideDateTime,
  "region": region->title,
  country,
  eventType,
  "image": select(
    _type == "post" => image{ asset, crop, "alt": coalesce(alt, asset->altText) },
    _type == "resource" => downloadThumbnail{ asset, crop, "alt": coalesce(alt, asset->altText) }
  ),
  "logo": logo{ asset, crop, "alt": coalesce(alt, asset->altText) }
`

export const SEARCH_RECORDS_QUERY = defineQuery(`
  *[_type in ["post", "conferenceEvent", "awardsProgramme", "resource"] && defined(slug.current)]{
    ${SEARCH_RECORD_PROJECTION}
  }
`)

// The same records for a set of ids, for the publish webhook. An id that is not returned was unpublished or deleted.
export const SEARCH_RECORDS_BY_ID_QUERY = defineQuery(`
  *[_id in $ids && _type in ["post", "conferenceEvent", "awardsProgramme", "resource"] && defined(slug.current)]{
    ${SEARCH_RECORD_PROJECTION}
  }
`)

// What POST /api/subscribe checks a signup against, read uncached and published (src/lib/subscribe-server.ts): the
// brand's pop-up interests with their Brevo attributes, and the shared list and confirmation email.
export const SUBSCRIBE_CONFIG_QUERY = defineQuery(`
  {
    "modal": *[_id == $subscribeModalId && _type == "subscribeModal"][0]{
      interests[]{ _key, "attribute": attribute.name, locked }
    },
    "settings": *[_id == $subscribeSettingsId && _type == "subscribeFormSettings"][0]{
      "listId": list.id,
      "templateId": confirmationTemplate.id
    }
  }
`)

// The brand's Search page copy (`$id` from searchPageDocumentId). Every field is required; toSearchPageCopy in
// src/lib/search-page-copy.ts returns null until the document is seeded and complete.
export const SEARCH_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "searchPage"][0]{
    title,
    breadcrumbHome,
    breadcrumbCurrent,
    placeholder,
    submitLabel,
    allLabel,
    articlesLabel,
    awardsLabel,
    eventsLabel,
    researchLabel,
    yearLabel,
    allYearsLabel,
    selectedLabel,
    clearFiltersLabel,
    clearAllLabel,
    summaryTemplate,
    typeSuffix,
    resultSingular,
    resultPlural,
    articleType,
    awardType,
    eventType,
    researchType,
    previousLabel,
    nextLabel,
    emptyQueryTitle,
    emptyQueryText,
    noResultsTitle,
    noResultsText,
    newSearchLabel
  }
`)

// Who hears about a confirmed signup (`$id` is SIGNUP_NOTIFICATION_SETTINGS_ID): the team's addresses and the Brevo
// sender the notification comes from. The id is dotted, so this must be fetched with the read token; without one it
// returns null. See src/lib/signup-notification.ts.
export const SIGNUP_NOTIFICATION_SETTINGS_QUERY = defineQuery(`
  *[_id == $id && _type == "signupNotificationSettings"][0]{
    notifyEmails,
    "senderId": notifySender.id
  }
`)

// Every brand's pop-up interests with their labels (`$ids` from subscribeModalDocumentId), so the signup notification
// names an attribute a reader holds from another brand's pop-up too.
export const SIGNUP_INTEREST_LABELS_QUERY = defineQuery(`
  *[_type == "subscribeModal" && _id in $ids]{
    _id,
    interests[]{ label, "attribute": attribute.name }
  }
`)

// An award category page: one category as awarded by one evergreen programme (`$programme` and `$category` are the
// slugs). Shared records carry no brand: the page is served on ClearView only, which the route checks.
// `^.^` inside the editions' winner filter is the category. `editions` holds only the programme's
// editions that have a winner in the category, newest first, each with those winner rows. The copy (description,
// eligibility, recognises, judging) is the category's own and shows on every programme's page for it.
export const AWARD_CATEGORY_QUERY = defineQuery(`
  *[_type == "awardCategory" && slug.current == $category][0]{
    _id,
    title,
    "seo": seo{ ${SEO} },
    "slug": slug.current,
    categoryGroup,
    description,
    eligibility,
    recognises,
    judging,
    "programme": *[_type == "awardsProgrammeGroup" && slug.current == $programme][0]{ _id, title, "slug": slug.current },
    // The winners link to their company profiles, under the Company Engagement page's slug.
    "companyEngagementSlug": ${COMPANY_ENGAGEMENT_SLUG},
    "editions": *[
      _type == "awardsProgramme"
      && programme->slug.current == $programme
      && ^._id in winners[].category._ref
    ] | order(startDate desc){
      _id,
      title,
      "slug": slug.current,
      startDate,
      "winners": winners[category._ref == ^.^._id]{
        _key,
        categoryGroup,
        people,
        displayName,
        "company": company->{ title, "slug": slug.current, "logo": logo{ ${IMAGE} } }
      }
    }
  }
`)

// The award category page's sidebar: OTHER_AWARDS_FILL (fragments.ts), shared with the Studio panel.
export const OTHER_AWARDS_QUERY = defineQuery(`${OTHER_AWARDS_FILL}`)

// The awards programme page's "Open awards programmes": OPEN_AWARDS_FILL (fragments.ts), shared with the Studio panel.
// `$editionId` is the page's own edition, `$today` the UK date.
export const OPEN_AWARDS_QUERY = defineQuery(`${OPEN_AWARDS_FILL}`)

// The award category page labels and the editor's sidebar picks (`$id` is AWARD_CATEGORY_PAGE_ID), one cached result
// for every category page. A pick whose edition is unpublished or deleted dereferences to a null edition and is dropped
// by the adapter. The sidebar's status labels are shared with the awards programme page and come from its document
// (`$statusesId` is AWARDS_PROGRAMME_PAGE_ID). The page 404s until both documents are published.
export const AWARD_CATEGORY_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "awardCategoryPage"][0]{
    breadcrumbHomeLabel,
    breadcrumbAwardsLabel,
    detailsHeading,
    eligibilityLabel,
    recognisesLabel,
    judgingLabel,
    winnersHeading,
    winnerLabel,
    otherProgrammesHeading,
    "otherProgrammes": otherProgrammes[]{ _key, title, "edition": edition->{ ${OTHER_AWARDS_EDITION} } },
    "statuses": *[_id == $statusesId && _type == "awardsProgrammePage"][0]{
      launchingSoonLabel,
      submissionsOpenLabel,
      ceremonyDueLabel,
      announcementDueLabel,
      winnersAnnouncedLabel
    }
  }
`)

// The /events/{slug} record: an awards edition or a conference event, whose slugs are unique across both types.
// `_type` tells the route which page to render, and each type projects its own fields. Shared records carry no
// brand: the page is served on ClearView only, which the route checks.
// Bodies are richText and use the article body projection for image alt text and video file URLs (ARTICLE_BODY).
// The programme's other editions are in AWARDS_PROGRAMME_HISTORY_QUERY, so this entry carries per-document tags only.
// Winner rows keep the array order, which groups them by category group.
export const AWARDS_PROGRAMME_QUERY = defineQuery(`
  *[_type in ["awardsProgramme", "conferenceEvent"] && slug.current == $slug][0]{
    _type,
    _type == "awardsProgramme" => {
      _id,
      title,
      "seo": seo{ ${SEO} },
      "slug": slug.current,
      standfirst,
      body[]{ ${ARTICLE_BODY} },
      "logo": logo{ ${IMAGE} },
      "programme": programme->{ _id, "slug": slug.current },
      "programmeRef": programme._ref,
      startDate,
      endDate,
      hideDateTime,
      nominationsOpeningDate,
      nominationsClosingDate,
      publicAnnouncement,
      country,
      "venue": venue->title,
      "venueAddress": venue->address,
      registerLink{ ${LINK} },
      highlightsVideoId,
      "highlightVideoThumbnail": highlightVideoThumbnail{ ${IMAGE} },
      highlightVideoDescription,
      "photographs": photographs[]{ _key, ${IMAGE} },
      judgesIntro[]{ ${ARTICLE_BODY} },
      judgesPanels[]{
        _key,
        name,
        "people": people[]->{ ${PERSON} }
      },
      winners[]{
        _key,
        categoryGroup,
        "category": category->{ title, "slug": slug.current },
        people,
        displayName,
        "banner": banner{ ${IMAGE} },
        "company": company->{ title, "logo": logo{ ${IMAGE} } }
      },
      finalistsIntro[]{ ${ARTICLE_BODY} },
      finalistRows[]{
        _key,
        categoryGroup,
        "category": category->{ _id, title, "slug": slug.current },
        companies
      },
      registrationSteps[]{ _key, text[]{ ${ARTICLE_BODY} } },
      sponsorTypes[]{
        _key,
        name,
        "companies": companies[]->{
          _id,
          title,
          "logo": logo{ ${IMAGE} },
          websiteUrl,
          about[]{ ${ARTICLE_BODY} },
          "aboutText": pt::text(about)
        }
      },
      faq[]{ _key, question, answer[]{ ${ARTICLE_BODY} } },
      "acclaimLink": acclaim->pdf.asset->url,
      "acclaimThumbnail": acclaim->thumbnailImage{ ${IMAGE} }
    },
    _type == "conferenceEvent" => {
      _id,
      title,
      "seo": seo{ ${SEO} },
      "slug": slug.current,
      eventType,
      body[]{ ${ARTICLE_BODY} },
      "logo": logo{ ${IMAGE} },
      "heroImage": heroImage{ ${IMAGE} },
      startDate,
      endDate,
      startTime,
      endTime,
      timezoneCode,
      hideDateTime,
      country,
      "venue": venue->{ title, address },
      eventFormat,
      whyAttend{ intro[]{ ${ARTICLE_BODY} }, points },
      speakerTypes[]{
        _key,
        name,
        "people": people[]->{ ${PERSON} }
      },
      "chairs": chairs[]->{ ${PERSON} },
      agenda[]{
        _key,
        title,
        items[]{
          _key,
          time,
          endTime,
          sessionType,
          title,
          text[]{ ${ARTICLE_BODY} },
          speakers[]{ _key, chair, "person": person->{ ${PERSON} } }
        }
      },
      sponsorTypes[]{
        _key,
        name,
        "companies": companies[]->{
          _id,
          title,
          "logo": logo{ ${IMAGE} },
          websiteUrl,
          about[]{ ${ARTICLE_BODY} },
          "aboutText": pt::text(about)
        }
      },
      techDemos[]{
        _key,
        title,
        "company": company->{ title, "logo": logo{ ${IMAGE} } },
        description[]{ ${ARTICLE_BODY} },
        "descriptionText": pt::text(description)
      },
      "relatedCoverage": relatedCoverage[]->{ _id, title, "slug": slug.current, brands },
      postEventReport{ title, content[]{ ${ARTICLE_BODY} }, "pdfUrl": pdf.asset->url }
    }
  }
`)

// An awards edition's programme history, `$programme` its programme ref and `$startDate` its date. A filter over every
// edition, so it is fetched apart from AWARDS_PROGRAMME_QUERY (cachedSanityTypeWide). `wonCategories`: the categories
// the programme has awarded in any edition; an award category page exists only for these. `previous`: the latest
// edition before this one, for the "View previous year" links.
export const AWARDS_PROGRAMME_HISTORY_QUERY = defineQuery(`
  {
    "wonCategories": array::unique(*[_type == "awardsProgramme" && programme._ref == $programme].winners[].category._ref),
    "previous": *[
      _type == "awardsProgramme"
      && programme._ref == $programme
      && startDate < $startDate
    ] | order(startDate desc)[0]{ "slug": slug.current }
  }
`)

// The awards programme page labels, headings and the editor's pinned open programmes (`$id` is AWARDS_PROGRAMME_PAGE_ID), one
// cached result for every edition page. Picks as on the award category page (AWARD_CATEGORY_PAGE_QUERY). The page
// 404s until the document is published.
export const AWARDS_PROGRAMME_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "awardsProgrammePage"][0]{
    breadcrumbHomeLabel,
    breadcrumbAwardsLabel,
    registerLabel,
    previousYearLabel,
    previousYearWinnersLabel,
    marketingKitText,
    acclaimLinkLabel,
    videoConsentText,
    videoConsentButton,
    videoDialogTitle,
    registrationOpenIntro,
    registrationClosedLabel,
    registrationClosedIntro,
    openProgrammesEmptyText,
    deadlineLabel,
    navOverviewLabel,
    navVideoLabel,
    navPhotosLabel,
    photosMoreLabel,
    navCategoriesLabel,
    navSponsorsLabel,
    sponsorSiteLabel,
    sponsorDialogLinkLabel,
    navJudgesLabel,
    navFinalistsLabel,
    navWinnersLabel,
    winnersAllLabel,
    navMarketingKitLabel,
    navFaqLabel,
    sponsorLink{ ${LINK} },
    allAwardsLink{ ${LINK} },
    launchingSoonLabel,
    submissionsOpenLabel,
    ceremonyDueLabel,
    announcementDueLabel,
    winnersAnnouncedLabel,
    overviewHeading,
    videoHeading,
    photosHeading,
    judgesHeading,
    finalistsHeading,
    winnersHeading,
    categoriesHeading,
    sponsorsHeading,
    marketingKitHeading,
    faqHeading,
    otherProgrammesHeading,
    "otherProgrammes": otherProgrammes[]{ _key, title, "edition": edition->{ ${OTHER_AWARDS_EDITION} } }
  }
`)

// The event page labels, headings and the editor's sidebar picks (`$id` is EVENT_PAGE_ID), one cached result for every
// event page. A pick whose event is unpublished or deleted dereferences to a null event and is dropped by the adapter.
// The page 404s until the document is published.
export const EVENT_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "eventPage"][0]{
    breadcrumbHomeLabel,
    breadcrumbEventsLabel,
    summitTypeLabel,
    briefingTypeLabel,
    webinarTypeLabel,
    statusLabel,
    upcomingLabel,
    pastLabel,
    eventFormatLabel,
    chairLabel,
    agendaChairLabel,
    venueLabel,
    addressLabel,
    dateLabel,
    timeLabel,
    navOverviewLabel,
    navSpeakersLabel,
    navWhyAttendLabel,
    navAgendaLabel,
    navTechDemosLabel,
    navSponsorsLabel,
    navVenueLabel,
    navRelatedCoverageLabel,
    overviewHeading,
    speakersHeading,
    whyAttendHeading,
    agendaHeading,
    techDemosHeading,
    readMoreLabel,
    showLessLabel,
    sponsorsHeading,
    sponsorSiteLabel,
    sponsorDialogLinkLabel,
    venueHeading,
    relatedCoverageHeading,
    relatedEventsHeading,
    "defaultHeroImage": defaultHeroImage{ ${IMAGE} },
    "relatedEvents": relatedEvents[]{ _key, title, "event": event->{ ${RELATED_EVENT} } },
    embedConsentText,
    embedConsentButton,
    reportDownloadButton
  }
`)

// The event page's "Related events" fill: RELATED_EVENTS_FILL (fragments.ts), shared with the Studio panel.
export const RELATED_EVENTS_QUERY = defineQuery(`${RELATED_EVENTS_FILL}`)

// The shared listings page (`$id` is SHARED_LISTINGS_PAGE_DOCUMENT_ID, a `page` document on ClearView): its blocks, the
// awards status labels (`$statusesId` is AWARDS_PROGRAMME_PAGE_ID) and the records of the open tab (`$tab`: awards,
// events or research; the other two lists come back empty) for its record listing block. One cached result per tab:
// every filter combination and page is applied by the adapter (src/lib/shared-listings.ts), as the lists are small.
// Statuses are derived there from the dates with `$today` (cachedUkToday), which the blocks' fills use too. Shared
// records carry no brand: the page is served on ClearView only, which the route checks. The page 404s until both
// documents are published.
// `hasWinners` counts winner rows as the edition page shows them: a category and a company that both resolve.
export const SHARED_LISTINGS_PAGE_QUERY = defineQuery(`
  {
    "page": *[_type == "page" && _id == $id && brand == $brand][0]{
      _id,
      title,
      "seo": seo{ ${SEO} },
      // The open tab's own SEO, and its label as the title when that is empty.
      "tabSeo": select($tab == "awards" => awardsSeo, $tab == "events" => eventsSeo, researchSeo){ ${SEO} },
      "tabLabel": blocks[_type == "recordListing"][0]{
        "label": select($tab == "awards" => awardsTabLabel, $tab == "events" => eventsTabLabel, researchTabLabel)
      }.label,
      blocks[]{ _key, _type, ${BLOCKS_PROJECTION} }
    },
    "statuses": *[_id == $statusesId && _type == "awardsProgrammePage"][0]{
      launchingSoonLabel,
      submissionsOpenLabel,
      ceremonyDueLabel,
      announcementDueLabel,
      winnersAnnouncedLabel
    },
    // The regions of the Awards and Events tabs (src/lib/regions.ts), in filter order.
    "regions": *[$tab in ["awards", "events"] && _type == "eventRegion" && defined(slug.current) && defined(title)]
      | order(lower(title) asc){ "slug": slug.current, title },
    "awards": *[$tab == "awards" && _type == "awardsProgramme" && defined(slug.current)]{
      _id,
      title,
      "slug": slug.current,
      startDate,
      endDate,
      hideDateTime,
      nominationsOpeningDate,
      nominationsClosingDate,
      publicAnnouncement,
      country,
      "programmeRegion": programme->region->slug.current,
      "venue": venue->title,
      // The card's picture: the edition logo, else its programme's.
      "logo": select(defined(logo.asset) => logo{ ${IMAGE} }, programme->logo{ ${IMAGE} }),
      "hasWinners": count(winners[defined(category->title) && defined(company->title)]) > 0
    },
    "events": *[$tab == "events" && _type == "conferenceEvent" && defined(slug.current)]{
      _id,
      title,
      "slug": slug.current,
      startDate,
      endDate,
      hideDateTime,
      country,
      "venue": venue->title,
      "logo": logo{ ${IMAGE} }
    },
    "research": *[$tab == "research" && _type == "resource" && category == "research" && defined(slug.current)]{
      _id,
      title,
      "slug": slug.current,
      publishedAt,
      // The report cover, as in the research lists elsewhere.
      "cover": downloadThumbnail{ ${IMAGE} }
    }
  }
`)

// A research report at /resource/{slug} and its Executive Summary page (/resource/{slug}/executive-summary), ClearView
// only. Everything both pages show. `body` also feeds the metadata description as plain text, as do the rich text
// summary, lead and introduction (pt::text). A field
// still holding a plain string from before the rich text change reads as null. Authors and the partner company
// dereference in the request's perspective, so a person or company unpublished after picking drops out (null) on the
// live site. The related research picks and fill go through relatedResearchItems (src/lib/research-report.ts), shared
// with the Studio panel.
// `executiveSummary` gathers the Executive Summary page's fields; its slug falls back to RESEARCH_SUMMARY_DEFAULT_SLUG
// for a report without `summarySlug`. `seo` and `summarySeo` are the pages' optional metadata overrides
// (generateMetadata).
export const RESEARCH_REPORT_QUERY = defineQuery(`
  *[_type == "resource" && slug.current == $slug][0]{
    _id,
    _type,
    title,
    "slug": slug.current,
    publishedAt,
    edition,
    standfirst,
    summary[]{ ${ARTICLE_BODY} },
    "summaryText": pt::text(summary),
    "bodyText": pt::text(body),
    body[]{
      _type == "chart" => { _key, _type, chartType, title, takeaway, source, prefix, suffix, max, data },
      _type != "chart" => { ${ARTICLE_BODY} }
    },
    format,
    gateEnabled,
    publication,
    "downloadThumbnail": downloadThumbnail{ ${IMAGE} },
    downloadUrl,
    "downloadFileUrl": downloadFile.asset->url,
    keyFindings[]{ _key, value, text, note },
    methodologyIntro[]{ ${ARTICLE_BODY} },
    methodology[]{ _key, label, value },
    charts[]{ _key, title, note, gauges[]{ _key, label, value, percent, current } },
    insights,
    "authors": authors[]->{ ${PERSON} },
    researchPartner{
      description,
      "company": company->{ _id, title, "logo": logo{ ${IMAGE} }, websiteUrl }
    },
    "executiveSummary": {
      "slug": coalesce(summarySlug.current, "executive-summary"),
      "lead": summaryLead[]{ ${ARTICLE_BODY} },
      "leadText": pt::text(summaryLead),
      "intro": summaryIntro[]{ ${ARTICLE_BODY} },
      "introText": pt::text(summaryIntro),
      "sections": summarySections[]{ _key, heading, body[]{ ${ARTICLE_BODY} } }
    },
    "seo": seo{ ${SEO} },
    "summarySeo": summarySeo{ ${SEO} },
    "relatedResearch": relatedResearch[]->{ ${RELATED_RESEARCH} },
    "relatedResearchFill": ${RELATED_RESEARCH_FILL}
  }
`)

export const REPORT_ACCESS_QUERY = defineQuery(`
  {
    "report": *[_type == "resource" && slug.current == $slug][0]{ title, format, gateEnabled },
    "listId": *[_id == $researchReportPageId && _type == "researchReportPage"][0].gateList.id
  }
`)

// The research report pages' labels and headings (`$id` is RESEARCH_REPORT_PAGE_ID), one cached result for every
// report. The pages 404 until the document is published.
export const RESEARCH_REPORT_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "researchReportPage"][0]{
    breadcrumbHomeLabel,
    breadcrumbResearchLabel,
    typeLabel,
    downloadLabel,
    readFullSummaryLabel,
    companyProfileLabel,
    navExecutiveSummaryLabel,
    navKeyFindingsLabel,
    navMethodologyLabel,
    navInsightsLabel,
    navResearchPartnerLabel,
    navRelatedResearchLabel,
    summaryBreadcrumbLabel,
    summaryTitle,
    summaryReportLabel,
    summaryEditionLabel,
    summaryDateLabel,
    summaryPartnerLabel,
    backToReportLabel,
    contentsHeading,
    pdfDownloadLabel,
    gateHeading,
    gateText,
    gateFirstNameLabel,
    gateLastNameLabel,
    gateCompanyLabel,
    gateEmailLabel,
    gateConsentText,
    gateSubmitLabel,
    gateFieldErrorText,
    gateErrorText,
    "gateList": gateList{ id, name },
    executiveSummaryHeading,
    keyFindingsHeading,
    methodologyHeading,
    insightsHeading,
    selectedInsightsHeading,
    researchPartnerHeading,
    relatedResearchHeading,
    keyTakeawaysHeading,
    mostReadHeading
  }
`)

// A partner profile at /{engagement}/{slug}, under the Company Engagement page's slug: one company, ClearView only. Companies carry no brand: the page is served on
// ClearView only, which the route checks (404 on the other hosts), like the other shared records. A company not in
// COMPANY_PROFILE_IDS_QUERY 404s too; that check and the activity (PARTNER_PROFILE_ACTIVITY_QUERY) are separate queries,
// so this entry carries per-document tags only. Every company with the slug is listed; the route takes the one with a profile.
// `about` is richText and uses the article body projection; `aboutText` feeds the metadata description.
// Sponsor interviews and official links are rows typed on the company (label plus linkField target); the awards archive
// titles are plain strings, not links.
export const PARTNER_PROFILE_QUERY = defineQuery(`
  *[_type == "company" && slug.current == $slug]{
    _id,
    title,
    "slug": slug.current,
    "logo": logo{ ${IMAGE} },
    "profileImage": profileImage{ ${IMAGE} },
    "seo": seo{ ${SEO} },
    about[]{ ${ARTICLE_BODY} },
    "aboutText": pt::text(about),
    websiteUrl,
    profileMetrics[]{ _key, value, text },
    profileFields[]{ _key, label, values },
    sponsorInterviews[]{ _key, label, link{ ${LINK_TARGET} } },
    awardsArchiveTitles,
    officialLinks[]{ _key, label, link{ ${LINK_TARGET} } }
  }
`)

// The ids of the companies with a partner profile (COMPANY_HAS_PROFILE), one result for every profile page.
export const COMPANY_PROFILE_IDS_QUERY = defineQuery(`
  *[_type == "company" && defined(slug.current) && ${COMPANY_HAS_PROFILE}]._id
`)

// A partner profile's activity, `$id` the company's. Derived, not typed: `sponsorships` are the editions and events that
// list the company in a sponsor tier, `recognition` the editions where it won, each with the categories it won there
// and the people who won when the award went to individuals (the row's display name is left out, as the profile
// already names the company). Both newest first. The programme title names an edition that belongs to a programme; an
// edition without one falls back to its own title in the adapter.
export const PARTNER_PROFILE_ACTIVITY_QUERY = defineQuery(`
  {
    "sponsorships": *[
      _type in ["awardsProgramme", "conferenceEvent"]
      && $id in sponsorTypes[].companies[]._ref
    ] | order(startDate desc){
      _id,
      _type,
      title,
      startDate,
      "programme": programme->title
    },
    "recognition": *[
      _type == "awardsProgramme"
      && $id in winners[].company._ref
    ] | order(startDate desc){
      _id,
      title,
      startDate,
      "programme": programme->title,
      "wins": winners[company._ref == $id && defined(category->title)]{ _key, "category": category->title, people }
    }
  }
`)

// The partner profile page's labels, headings and the two optional links (breadcrumb section, awards archive), `$id` is
// PARTNER_PROFILE_PAGE_ID, one cached result for every company. The page 404s until the document is published.
export const PARTNER_PROFILE_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "partnerProfilePage"][0]{
    breadcrumbHomeLabel,
    breadcrumbProfileLabel,
    breadcrumbProfileLink{ ${LINK_TARGET} },
    typeLabel,
    websiteLinkLabel,
    atAGlanceLabel,
    sponsorActivityText,
    archiveLinkLabel,
    archiveLink{ ${LINK_TARGET} },
    fieldsHeading,
    activityHeading,
    sponsorActivityHeading,
    recognitionHeading,
    coverageHeading,
    sponsorInterviewsHeading,
    archiveCoverageHeading,
    officialLinksHeading
  }
`)

// The Company Engagement page's records (ClearView only), fetched once for all its blocks, as flat records
// the view (src/sanity/company-engagement-view.ts) builds every list from: the companies with a profile
// (COMPANY_HAS_PROFILE), each with its About as plain text; the awards editions, events, research reports and posts
// with the company references that count as activity, as ids (`_ref`, never dereferenced here: the view joins them to
// the companies). Venues, speakers, judges and people do not count. Posts follow the brand rule of the Sponsored
// content block (every editorial brand on ClearView). Only the fields the view reads: a logo without its alt (a card's
// logo is decorative), winners without keys, reports without ids. Read only when the view's cache misses
// (src/sanity/company-engagement-cache.ts).
export const COMPANY_ENGAGEMENT_QUERY = defineQuery(`
  {
    "companies": *[_type == "company" && defined(slug.current) && ${COMPANY_HAS_PROFILE}]{
      _id,
      title,
      "slug": slug.current,
      "logo": logo{ asset, hotspot, crop },
      "about": pt::text(about)
    },
    "awards": *[_type == "awardsProgramme" && defined(slug.current)]{
      _id,
      title,
      "slug": slug.current,
      startDate,
      "winners": winners[defined(company._ref)]{ "company": company._ref, "category": category->title },
      "sponsors": sponsorTypes[].companies[]._ref,
      "charityPartners": charityPartners[]._ref
    },
    "events": *[_type == "conferenceEvent" && defined(slug.current)]{
      _id,
      title,
      "slug": slug.current,
      startDate,
      "sponsors": sponsorTypes[].companies[]._ref,
      "techDemos": techDemos[defined(company._ref)].company._ref
    },
    "research": *[_type == "resource" && defined(researchPartner.company._ref)]{
      publishedAt,
      "company": researchPartner.company._ref
    },
    "posts": *[
      _type == "post"
      && defined(slug.current)
      && (defined(sponsor) || defined(contributor))
      && ($brand == "clearview" || $brand in brands)
    ]{
      _id,
      title,
      "slug": slug.current,
      brands,
      publishedAt,
      "sponsor": sponsor._ref,
      "contributor": contributor._ref
    }
  }
`)

// The Company Engagement page's current slug (`$id` is COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID): the page is served at it and
// company profiles under it. One small cached result (fetchCompanyEngagementSlug) that publishing the page expires.
export const COMPANY_ENGAGEMENT_SLUG_QUERY = defineQuery(`
  *[_type == "page" && _id == $id && brand == "clearview"][0].slug.current
`)

// What the proxy (src/sanity/redirect-route.ts) loads with the redirects, in one request: the Company Engagement page's
// slug and former slugs (`$id` is COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID), so a request under a former slug gets a 301 to
// the same path under the current one; and every report's slug with its summary slug (RESEARCH_REPORT_QUERY's rule),
// so a missing Executive Summary is a 404 before rendering (src/sanity/summary-route.ts).
export const PROXY_ROUTES_QUERY = defineQuery(`
  {
    "engagement": *[_type == "page" && _id == $id && brand == "clearview"][0]{ "slug": slug.current, formerSlugs },
    "summaries": *[_type == "resource" && defined(slug.current)]{
      "slug": slug.current,
      "summary": coalesce(summarySlug.current, "executive-summary")
    }
  }
`)

// The Company Engagement page document (`$id` is COMPANY_ENGAGEMENT_PAGE_DOCUMENT_ID), built from blocks like any page.
// Its records are COMPANY_ENGAGEMENT_QUERY's. `$today` is for the blocks that read it (BLOCKS_PROJECTION).
export const COMPANY_ENGAGEMENT_PAGE_QUERY = defineQuery(`
  *[_type == "page" && _id == $id && brand == $brand][0]{
    _id,
    title,
    "seo": seo{ ${SEO} },
    blocks[]{ _key, _type, ${BLOCKS_PROJECTION} }
  }
`)

// The not-found page's texts, `$id` is NOT_FOUND_PAGE_ID: one document and one cached result for every brand, so no
// `$brand`. Null until the document is published; the page then shows the design texts from src/lib/not-found-copy.ts.
export const NOT_FOUND_PAGE_QUERY = defineQuery(`
  *[_id == $id && _type == "notFoundPage"][0]{ title, description, buttonLabel }
`)

// Every document behind a public URL of `$brand`, for the brand's CMS sitemap (src/sanity/sitemap.ts), with what
// decides whether the URL is listed: its noindex and canonical override, and the labels documents the ClearView
// templates require (each page is a 404 without its own). The ClearView records (`cv`) are fetched on ClearView only.
// `$categoriesId` is the brand's Categories page id ("" on ClearView, which has none).
const SITEMAP_SEO = /* groq */ `"seo": seo{ canonical, noIndex }`

export const SITEMAP_QUERY = defineQuery(`
  {
    "home": *[_type == "page" && brand == $brand && slug.current == "home"][0]{ _updatedAt, ${SITEMAP_SEO} },
    "pages": *[
      _type == "page"
      && brand == $brand
      && defined(slug.current)
      && !(slug.current in ["home", "categories", "research", "shared-listings"])
      && _id != $companyEngagementId
    ]{ "slug": slug.current, _updatedAt, ${SITEMAP_SEO} },
    "categoriesPage": *[_type == "page" && _id == $categoriesId && brand == $brand][0]{ _updatedAt, ${SITEMAP_SEO} },
    "posts": *[_type == "post" && defined(slug.current) && $brand in brands] | order(publishedAt desc){
      "slug": slug.current,
      "firstBrand": brands[0],
      _updatedAt,
      ${SITEMAP_SEO}
    },
    "redirectSources": *[_type == "redirect" && $brand in brands].source,
    "cv": {
      "awardCategoryLabels": defined(*[$brand == "clearview" && _id == $awardCategoryPageId && _type == "awardCategoryPage"][0]._id),
      "awardsLabels": defined(*[$brand == "clearview" && _id == $awardsProgrammePageId && _type == "awardsProgrammePage"][0]._id),
      "eventLabels": defined(*[$brand == "clearview" && _id == $eventPageId && _type == "eventPage"][0]._id),
      "researchLabels": defined(*[$brand == "clearview" && _id == $researchReportPageId && _type == "researchReportPage"][0]._id),
      "companyLabels": defined(*[$brand == "clearview" && _id == $partnerProfilePageId && _type == "partnerProfilePage"][0]._id),
      "sharedListings": *[$brand == "clearview" && _type == "page" && _id == $sharedListingsId && brand == $brand][0]{
        _updatedAt,
        ${SITEMAP_SEO},
        "awardsSeo": awardsSeo{ canonical, noIndex },
        "eventsSeo": eventsSeo{ canonical, noIndex },
        "researchSeo": researchSeo{ canonical, noIndex }
      },
      "companyEngagement": *[$brand == "clearview" && _type == "page" && _id == $companyEngagementId && brand == $brand][0]{ "slug": slug.current, _updatedAt, ${SITEMAP_SEO} },
      "records": *[$brand == "clearview" && _type in ["awardsProgramme", "conferenceEvent"] && defined(slug.current)]{
        _type,
        "slug": slug.current,
        _updatedAt,
        ${SITEMAP_SEO}
      },
      "editions": *[$brand == "clearview" && _type == "awardsProgramme" && defined(programme->slug.current)]{
        _updatedAt,
        "programme": programme->slug.current,
        "categories": winners[defined(category._ref)].category->{ "slug": slug.current, _updatedAt, ${SITEMAP_SEO} }
      },
      "resources": *[$brand == "clearview" && _type == "resource" && defined(slug.current)]{
        "slug": slug.current,
        _updatedAt,
        ${SITEMAP_SEO},
        "summarySeo": summarySeo{ canonical, noIndex },
        "summary": {
          "slug": select(format == "web" => null, coalesce(summarySlug.current, "executive-summary")),
          "lead": summaryLead[]{ _key },
          "intro": summaryIntro[]{ _key },
          "sections": summarySections[]{ heading, "body": body[]{ _key } }
        }
      },
      "companies": *[$brand == "clearview" && _type == "company" && defined(slug.current) && ${COMPANY_HAS_PROFILE}]{
        "slug": slug.current,
        _updatedAt,
        ${SITEMAP_SEO}
      }
    }
  }
`)

// Every redirect editors manage in Sanity, for the proxy (src/sanity/redirect-route.ts), which keys them by brand and
// source. The destination is resolved per brand with resolveHref; an unpublished document dereferences to null.
export const REDIRECTS_QUERY = defineQuery(`
  *[_type == "redirect" && defined(source) && count(brands) > 0]{
    _id,
    source,
    brands,
    permanent,
    destination{ ${LINK_TARGET} }
  }
`)

// The links of a brand's /llms.txt (src/app/sites/[brand]/llms.txt): an editorial brand's latest posts whose canonical
// home it is; ClearView's awards open for entries, upcoming conference events and latest research. Noindex records
// are left out. `$today` is the UK date (cachedUkToday).
export const LLMS_QUERY = defineQuery(`
  {
    "posts": *[
      _type == "post"
      && defined(slug.current)
      && brands[0] == $brand
      && seo.noIndex != true
    ] | order(publishedAt desc)[0...15]{ title, "slug": slug.current },
    "awards": *[
      $brand == "clearview"
      && _type == "awardsProgramme"
      && defined(slug.current)
      && nominationsClosingDate >= $today
      && seo.noIndex != true
    ] | order(nominationsClosingDate asc)[0...10]{ _type, title, "slug": slug.current },
    "events": *[
      $brand == "clearview"
      && _type == "conferenceEvent"
      && defined(slug.current)
      && coalesce(endDate, startDate) >= $today
      && seo.noIndex != true
    ] | order(startDate asc)[0...10]{ _type, title, "slug": slug.current },
    "research": *[
      $brand == "clearview"
      && _type == "resource"
      && category == "research"
      && defined(slug.current)
      && seo.noIndex != true
    ] | order(publishedAt desc)[0...5]{ _type, title, "slug": slug.current }
  }
`)

export const REPORT_PDF_BRAND_QUERY = defineQuery(`
  *[_id == $id && _type == "brand"][0]{
    title,
    "logo": logo.asset->{ url, "width": metadata.dimensions.width, "height": metadata.dimensions.height }
  }
`)
