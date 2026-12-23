import { UsersIcon } from '@sanity/icons/Users'
import { defineArrayMember, defineField, defineType } from 'sanity'

type Region = { name?: string; people?: { _ref?: string }[] }

/** The first person listed in two regions, as a validation message; true when everyone is listed once. */
function onePlacePerPerson(regions: Region[] | undefined) {
  // Person id → the index of the first region listing them. A repeat inside one region is the people field's own rule.
  const seen = new Map<string, number>()

  for (const [index, region] of (regions ?? []).entries()) {
    for (const person of region.people ?? []) {
      if (!person._ref) {
        continue
      }

      const first = seen.get(person._ref)

      if (first !== undefined && first !== index) {
        return `A person is listed in both "${regions?.[first]?.name ?? ''}" and "${region.name ?? ''}"`
      }

      seen.set(person._ref, index)
    }
  }

  return true
}

/*
 * The Editorial Board: one document for every brand with the fixed id EDITORIAL_BOARD_ID from `src/brands.ts`, opened
 * as "Editorial Board" in the Companies folder. Each brand's Editorial Board page shows it through its Editorial Board
 * block, regions in this order and people in the order listed.
 */
export const editorialBoard = defineType({
  name: 'editorialBoard',
  title: 'Editorial Board',
  type: 'document',
  icon: UsersIcon,
  fields: [
    defineField({
      name: 'regions',
      title: 'Regions',
      type: 'array',
      of: [defineArrayMember({ type: 'personGroup', title: 'Region' })],
      validation: (Rule) => [Rule.required().min(1), Rule.custom((regions: Region[] | undefined) => onePlacePerPerson(regions))],
    }),
  ],
  preview: {
    prepare: () => ({ title: 'Editorial Board', media: UsersIcon }),
  },
})
