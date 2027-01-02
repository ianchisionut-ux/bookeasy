// The booking marketplace is the homepage. Keep /descopera for existing links
// and city pages, with one canonical URL and no extra network round trip.
export { default } from './descopera/page'
export { metadata } from './descopera/layout'
export const dynamic = 'force-dynamic'
