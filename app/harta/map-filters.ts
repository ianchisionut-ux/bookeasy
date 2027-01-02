import { canonicalCategory, PUBLIC_CATEGORY_GROUPS, SIGNUP_CATEGORY_GROUPS, type BusinessCategory, type PublicCategory } from '../../lib/business-categories'

export type GroupId = typeof PUBLIC_CATEGORY_GROUPS[number]['id']
type ListItem = { category: BusinessCategory }

export function groupFor(category: BusinessCategory) {
  const value = canonicalCategory(category)
  return PUBLIC_CATEGORY_GROUPS.find(group => group.categories.some(item => item === value))?.id ?? 'legacy'
}

export function mapGroups(items: ListItem[]) {
  // Retain a toggle for older categories while at least one such business is listed.
  const active = new Set<GroupId>(SIGNUP_CATEGORY_GROUPS.map(group => group.id))
  for (const item of items) active.add(groupFor(item.category))
  return PUBLIC_CATEGORY_GROUPS.filter(group => active.has(group.id))
}

export function filterPins<T extends ListItem>(items: T[], hidden: GroupId[], category: PublicCategory | 'ALL') {
  return items.filter(item => !hidden.includes(groupFor(item.category)) &&
    (category === 'ALL' || canonicalCategory(item.category) === category))
}
