import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getImage } from 'astro:assets'
import { contentImages } from '@utils/contentImages'
import { baseUrl } from '@utils/urlUtils'

// 仅当公开副本与文章配图逐字节相同，才复用文章的 WebP。单独换图仍以清单为准。
type Preview = { src: string, width?: number, height?: number }
const previews = new Map<string, Promise<Preview>>()

export function photoPreview(src: string) {
    if (import.meta.env.DEV) return preview(src)
    const cached = previews.get(src)
    if (cached) return cached
    const result = preview(src)
    previews.set(src, result)
    return result
}

async function preview(src: string): Promise<Preview> {
    const key = src.replace(/^\/photos\//, '/src/content/blog/')
    const image = contentImages[key]
    const original = baseUrl(src)
    if (!image) return { src: original }
    const [published, article] = await Promise.all([readFile(join('public', src)), readFile(join(process.cwd(), key))])
    if (!published.equals(article)) return { src: original }
    const optimized = await getImage({ src: image, format: 'webp', width: 800 })
    return { src: optimized.src, width: Number(optimized.attributes.width), height: Number(optimized.attributes.height) }
}
