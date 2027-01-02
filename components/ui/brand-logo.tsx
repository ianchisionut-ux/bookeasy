import Image from 'next/image'

const marks = {
  light: { src: '/brand/wordmark.webp', width: 520, height: 200 },
  dark: { src: '/brand/wordmark-reverse.webp', width: 520, height: 200 },
  mark: { src: '/logo-mark-square.png', width: 512, height: 512 },
}

type BrandLogoProps = {
  variant?: keyof typeof marks
  className?: string
  priority?: boolean
  alt?: string
}

/** Use the supplied wordmark rather than re-typesetting it with the UI font. */
export default function BrandLogo({ variant = 'light', className = 'h-10 w-auto', priority = false, alt = 'BookEasy' }: BrandLogoProps) {
  return <Image {...marks[variant]} alt={alt} unoptimized priority={priority} className={className} />
}
