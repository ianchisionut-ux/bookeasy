import { readdir, mkdir } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

// Rebuild after adding or replacing public/categories/*.webp. Serve these small
// cards directly from static storage, keeping the large originals for profiles.
const dir = path.join(process.cwd(), 'public', 'categories')
const preview = path.join(dir, 'cards')
await mkdir(preview, { recursive: true })
for (const name of await readdir(dir)) {
  if (!name.endsWith('.webp')) continue
  await sharp(path.join(dir, name))
    .resize(320, 228, { fit: 'cover', withoutEnlargement: true })
    .webp({ quality: 72, effort: 5 })
    .toFile(path.join(preview, name))
}
