import { ArrowRightIcon } from '@sanity/icons/ArrowRight'
import { BookIcon } from '@sanity/icons/Book'
import { BookmarkIcon } from '@sanity/icons/Bookmark'
import { CalendarIcon } from '@sanity/icons/Calendar'
import { CaseIcon } from '@sanity/icons/Case'
import { CogIcon } from '@sanity/icons/Cog'
import { DocumentIcon } from '@sanity/icons/Document'
import { DocumentPdfIcon } from '@sanity/icons/DocumentPdf'
import { DocumentTextIcon } from '@sanity/icons/DocumentText'
import { EarthGlobeIcon } from '@sanity/icons/EarthGlobe'
import { EnvelopeIcon } from '@sanity/icons/Envelope'
import { FolderIcon } from '@sanity/icons/Folder'
import { InboxIcon } from '@sanity/icons/Inbox'
import { InsertBelowIcon } from '@sanity/icons/InsertBelow'
import { MenuIcon } from '@sanity/icons/Menu'
import { ErrorOutlineIcon } from '@sanity/icons/ErrorOutline'
import { SearchIcon } from '@sanity/icons/Search'
import { SparklesIcon } from '@sanity/icons/Sparkles'
import { StarIcon } from '@sanity/icons/Star'
import { TagIcon } from '@sanity/icons/Tag'
import { TrendUpwardIcon } from '@sanity/icons/TrendUpward'
import { UserIcon } from '@sanity/icons/User'
import { UsersIcon } from '@sanity/icons/Users'
import type { StructureResolver } from 'sanity/structure'

import {
  AWARD_CATEGORY_PAGE_ID,
  AWARDS_PROGRAMME_PAGE_ID,
  BRAND_KEYS,
  BRANDS,
  EVENT_PAGE_ID,
  NOT_FOUND_PAGE_ID,
  PARTNER_PROFILE_PAGE_ID,
  RESEARCH_REPORT_PAGE_ID,
  SIGNUP_NOTIFICATION_SETTINGS_ID,
  SUBSCRIBE_FORM_SETTINGS_ID,
  articlePageDocumentId,
  brandDocumentId,
  footerDocumentId,
  headerDocumentId,
  isEditorialBrandKey,
  mostReadDocumentId,
  searchPageDocumentId,
  subscribeModalDocumentId,
} from '@/brands'
import { BRIEF_SETTINGS_ID } from '@/lib/brief-prompt'
import { INFOGRAPHIC_SETTINGS_ID } from '@/lib/infographic-prompt'
import { RESEARCH_GENERATION_SETTINGS_ID } from '@/lib/research-generation-prompt'

export const structure: StructureResolver = (S) =>
  S.list()
    .title('Publishing')
    .items([
      ...BRAND_KEYS.map((key) =>
        S.listItem()
          .title(BRANDS[key].title)
          .icon(EarthGlobeIcon)
          .child(
            S.list()
              .title(BRANDS[key].title)
              .items([
                S.listItem()
                  .title('Pages')
                  .icon(DocumentIcon)
                  .child(
                    S.documentTypeList('page')
                      .title('Pages')
                      .filter('_type == "page" && brand == $brand')
                      .params({ brand: key })
                      .initialValueTemplates([S.initialValueTemplateItem('page-by-brand', { brand: key })]),
                  ),
                // ClearView carries no articles and sends no newsletter, so its folder has neither.
                ...(isEditorialBrandKey(key)
                  ? [
                      S.listItem()
                        .title('Articles')
                        .icon(FolderIcon)
                        .child(
                          S.list()
                            .title('Articles')
                            .items([
                              S.listItem()
                                .title('Posts')
                                .icon(DocumentTextIcon)
                                .child(
                                  S.documentTypeList('post')
                                    .title('Posts')
                                    .filter('_type == "post" && $brand in brands')
                                    .params({ brand: key })
                                    .initialValueTemplates([
                                      S.initialValueTemplateItem('post-by-brand', { brand: key }),
                                    ]),
                                ),
                              S.listItem()
                                .title('Research articles')
                                .icon(DocumentTextIcon)
                                .child(
                                  S.documentTypeList('post')
                                    .title('Research articles')
                                    .filter('_type == "post" && $brand in brands && isResearch == true')
                                    .params({ brand: key })
                                    .initialValueTemplates([
                                      S.initialValueTemplateItem('research-post-by-brand', { brand: key }),
                                    ]),
                                ),
                              S.listItem()
                                .title('Most read')
                                .icon(TrendUpwardIcon)
                                .child(S.document().schemaType('mostRead').documentId(mostReadDocumentId(key))),
                              S.listItem()
                                .title('Article page texts')
                                .icon(DocumentTextIcon)
                                .child(
                                  S.document().schemaType('articlePage').documentId(articlePageDocumentId(key)),
                                ),
                            ]),
                        ),
                      S.listItem()
                        .title('Newsletter issues')
                        .icon(EnvelopeIcon)
                        .child(
                          S.documentTypeList('newsletterIssue')
                            .title('Newsletter issues')
                            .filter('_type == "newsletterIssue" && brand == $brand')
                            .params({ brand: key })
                            .initialValueTemplates([
                              S.initialValueTemplateItem('newsletter-issue-by-brand', { brand: key }),
                            ]),
                        ),
                    ]
                  : []),
                S.listItem()
                  .title('Header')
                  .icon(MenuIcon)
                  .child(S.document().schemaType(BRANDS[key].headerType).documentId(headerDocumentId(key))),
                S.listItem()
                  .title('Footer')
                  .icon(InsertBelowIcon)
                  .child(S.document().schemaType(BRANDS[key].footerType).documentId(footerDocumentId(key))),
                S.listItem()
                  .title('Subscribe pop-up')
                  .icon(EnvelopeIcon)
                  .child(S.document().schemaType('subscribeModal').documentId(subscribeModalDocumentId(key))),
                S.listItem()
                  .title('Search page')
                  .icon(SearchIcon)
                  .child(S.document().schemaType('searchPage').documentId(searchPageDocumentId(key))),
                S.listItem()
                  .title('Brand settings')
                  .icon(CogIcon)
                  .child(S.document().schemaType('brand').documentId(brandDocumentId(key))),
              ]),
          ),
      ),
      S.divider(),
      // Posts of every brand, how they are classified and who wrote them, and what the infographic, brief and research
      // report generators are told.
      S.listItem()
        .title('Articles')
        .icon(FolderIcon)
        .child(
          S.list()
            .title('Articles')
            .items([
              S.documentTypeListItem('post').title('All posts').icon(DocumentTextIcon),
              S.divider(),
              S.documentTypeListItem('category').title('Categories').icon(FolderIcon),
              S.documentTypeListItem('topic').title('Topics').icon(TagIcon),
              S.documentTypeListItem('region').title('Regions').icon(EarthGlobeIcon),
              S.documentTypeListItem('author').title('Authors').icon(UsersIcon),
              S.divider(),
              S.listItem()
                .title('Infographic instructions')
                .icon(SparklesIcon)
                .child(S.document().schemaType('infographicSettings').documentId(INFOGRAPHIC_SETTINGS_ID)),
              S.listItem()
                .title('Brief instructions')
                .icon(SparklesIcon)
                .child(S.document().schemaType('briefSettings').documentId(BRIEF_SETTINGS_ID)),
              S.listItem()
                .title('Research generation instructions')
                .icon(SparklesIcon)
                .child(
                  S.document().schemaType('researchGenerationSettings').documentId(RESEARCH_GENERATION_SETTINGS_ID),
                ),
            ]),
        ),
      // What every subscribe form shares: the Brevo list and the confirmation email; and who hears about new signups.
      S.listItem()
        .title('Forms')
        .icon(InboxIcon)
        .child(
          S.list()
            .title('Forms')
            .items([
              S.listItem()
                .title('Subscribe form settings')
                .icon(CogIcon)
                .child(S.document().schemaType('subscribeFormSettings').documentId(SUBSCRIBE_FORM_SETTINGS_ID)),
              S.listItem()
                .title('Signup notifications')
                .icon(EnvelopeIcon)
                .child(
                  S.document().schemaType('signupNotificationSettings').documentId(SIGNUP_NOTIFICATION_SETTINGS_ID),
                ),
            ]),
        ),
      // The not-found page's texts, one document for every brand.
      S.listItem()
        .title('404 page')
        .icon(ErrorOutlineIcon)
        .child(S.document().schemaType('notFoundPage').documentId(NOT_FOUND_PAGE_ID)),
      // Redirects editors manage, on any of the four brands. The proxy applies them before any page.
      S.documentTypeListItem('redirect').title('Redirects').icon(ArrowRightIcon),
      S.divider(),
      // Shared records. They belong to the group, not to one brand: filtering
      // them by the host brand would hide them from clearviewpublishing.com.
      S.listItem()
        .title('Awards')
        .icon(StarIcon)
        .child(
          S.list()
            .title('Awards')
            .items([
              S.documentTypeListItem('awardsProgrammeGroup')
                .title('Programmes')
                .icon(BookmarkIcon),
              S.documentTypeListItem('awardsProgramme')
                .title('Editions')
                .icon(StarIcon),
              S.documentTypeListItem('awardCategory')
                .title('Categories')
                .icon(TagIcon),
              S.documentTypeListItem('acclaim').title('Acclaim').icon(BookIcon),
              S.divider(),
              S.documentTypeListItem('eventRegion').title('Event regions').icon(EarthGlobeIcon),
              S.listItem()
                .title('Awards page texts')
                .icon(StarIcon)
                .child(S.document().schemaType('awardsProgrammePage').documentId(AWARDS_PROGRAMME_PAGE_ID)),
              S.listItem()
                .title('Category page texts')
                .icon(TagIcon)
                .child(S.document().schemaType('awardCategoryPage').documentId(AWARD_CATEGORY_PAGE_ID)),
            ]),
        ),
      // Each shared record folder: its records, then after a divider the texts its page template shares.
      S.listItem()
        .title('Events')
        .icon(CalendarIcon)
        .child(
          S.list()
            .title('Events')
            .items([
              S.documentTypeListItem('conferenceEvent').title('Events').icon(CalendarIcon),
              S.divider(),
              S.listItem()
                .title('Event page texts')
                .icon(CalendarIcon)
                .child(S.document().schemaType('eventPage').documentId(EVENT_PAGE_ID)),
            ]),
        ),
      S.listItem()
        .title('Resources')
        .icon(DocumentPdfIcon)
        .child(
          S.list()
            .title('Resources')
            .items([
              S.documentTypeListItem('resource').title('Resources').icon(DocumentPdfIcon),
              S.divider(),
              S.listItem()
                .title('Resource page texts')
                .icon(DocumentPdfIcon)
                .child(S.document().schemaType('researchReportPage').documentId(RESEARCH_REPORT_PAGE_ID)),
            ]),
        ),
      S.divider(),
      S.listItem()
        .title('Companies')
        .icon(CaseIcon)
        .child(
          S.list()
            .title('Companies')
            .items([
              S.documentTypeListItem('company').title('Companies').icon(CaseIcon),
              S.documentTypeListItem('person').title('People').icon(UserIcon),
              S.divider(),
              S.listItem()
                .title('Company page texts')
                .icon(CaseIcon)
                .child(S.document().schemaType('partnerProfilePage').documentId(PARTNER_PROFILE_PAGE_ID)),
            ]),
        ),
    ])
