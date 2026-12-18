import type { CSSProperties } from 'react'

// Cover photo framing, stored on Business.heroImagePosition as "x y zoom".
// x/y are the focal point in percent of the photo (0–100); zoom is 1–2.5.
// The same focal point stays visible in every frame: the wide banner on the
// public page, the marketplace card and the small avatar on the booking page.
export type HeroImagePosition = { x: number; y: number; zoom: number }

export const DEFAULT_HERO_IMAGE_POSITION: HeroImagePosition = { x: 50, y: 50, zoom: 1 }
export const MAX_HERO_IMAGE_ZOOM = 2.5

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function normalizeHeroImagePosition(value: Partial<HeroImagePosition>): HeroImagePosition {
  const x = Number(value.x)
  const y = Number(value.y)
  const zoom = Number(value.zoom)
  return {
    x: Number.isFinite(x) ? Math.round(clamp(x, 0, 100) * 10) / 10 : DEFAULT_HERO_IMAGE_POSITION.x,
    y: Number.isFinite(y) ? Math.round(clamp(y, 0, 100) * 10) / 10 : DEFAULT_HERO_IMAGE_POSITION.y,
    zoom: Number.isFinite(zoom) ? Math.round(clamp(zoom, 1, MAX_HERO_IMAGE_ZOOM) * 100) / 100 : DEFAULT_HERO_IMAGE_POSITION.zoom,
  }
}

export function parseHeroImagePosition(value: string | null | undefined): HeroImagePosition {
  if (!value) return DEFAULT_HERO_IMAGE_POSITION
  const [x, y, zoom] = value.trim().split(/\s+/).map(Number)
  return normalizeHeroImagePosition({ x, y, zoom })
}

export function serializeHeroImagePosition(value: HeroImagePosition): string | null {
  const position = normalizeHeroImagePosition(value)
  const isDefault = position.x === 50 && position.y === 50 && position.zoom === 1
  return isDefault ? null : `${position.x} ${position.y} ${position.zoom}`
}

export function heroImageStyle(value: string | HeroImagePosition | null | undefined): CSSProperties | undefined {
  const position = typeof value === 'string' || value == null ? parseHeroImagePosition(value) : normalizeHeroImagePosition(value)
  if (position.x === 50 && position.y === 50 && position.zoom === 1) return undefined
  const origin = `${position.x}% ${position.y}%`
  return {
    objectPosition: origin,
    ...(position.zoom > 1 ? { transform: `scale(${position.zoom})`, transformOrigin: origin } : {}),
  }
}
