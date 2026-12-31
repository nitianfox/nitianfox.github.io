import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import sharp from 'sharp'
import { h } from 'hastscript'
import type { Root, Element } from 'hast'
import type { VFile } from 'vfile'
import photos from '../data/photos.json'

// 只处理摄影模板。以后增加小节或换图时宁可回到普通文章，也不跳过正文或独立封面。
export function rehypePhotoEssay() {
  return async (tree: Root, file: VFile) => {
    if (!file.path) return
    const dir = dirname(file.path)
    const series = photos.groups.find(g => g.slug === basename(dir))
    if (!series || basename(dirname(dir)) !== 'blog') return
    const meta = (file.data.astro as { frontmatter?: { image?: string, photoEssay?: boolean } })?.frontmatter
    if (meta?.image !== './cover.jpg') return

    const blocks = tree.children.filter(n => n.type !== 'text' || n.value.trim())
    if (blocks.length !== 5 || !['blockquote','h2','p','h2','p'].every((tag,i) => {
      const el = blocks[i]
      return el.type === 'element' && el.tagName === tag
    })) return
    const [facts, heading, note, preview, gallery] = blocks as Element[]
    const figures = gallery.children.filter(n => n.type !== 'text' || n.value.trim())
    if (!figures.length || figures.length !== series.images.length) return
    const prints: Element[] = []
    for (const [i, figure] of figures.entries()) {
      if (figure.type !== 'element' || figure.tagName !== 'figure') return
      const image = figure.children[0]
      if (image?.type !== 'element' || image.tagName !== 'img') return
      const filename = basename(series.images[i].src)
      if (image.properties.src !== './'+filename || !/^\d+\.jpg$/.test(filename)) return
      const caption = String(image.properties.title || image.properties.alt || '')
      const pair = i > 0 && !(i === figures.length-1 && i % 2 === 1)
      const responsive = {
        ...image.properties,
        sizes: pair ? '(min-width: 680px) min(44vw, 480px), 90vw'
          : i === 0 ? '(min-width: 800px) min(58vw, 640px), 90vw' : 'min(90vw, 980px)',
        loading: i ? 'lazy' : 'eager', fetchpriority: i ? 'auto' : 'high',
      }
      // Astro 的 rehypeImages 在序列化之前将宽度数组交给 getImage。
      // HAST 自带的 widths 属性仅指 SVG 字符串。
      Object.assign(responsive, {widths:[480, 800, 1200, 1600]})
      prints.push(h('figure.photo-print', {id:'image-'+filename.slice(0,-4)}, [
        h('span.photo-anchor', {id:'print-'+filename.slice(0,-4),ariaHidden:'true'}),
        {...image, properties:responsive},
        h('figcaption', [h('span', {ariaHidden:'true'}, String(i+1).padStart(2,'0')+' '), caption]),
      ]))
    }

    const [cover, first] = await Promise.all(['cover.jpg', basename(series.images[0].src)].map(name => readFile(join(dir,name))))
    if (!cover.equals(first)) return
    // 取首张原图五个纵向色区的均色，作为本组的印样色条。
    const samples = await sharp(first).rotate().resize(5,1,{fit:'fill'}).toColourspace('srgb').removeAlpha().raw().toBuffer()
    const palette = h('div.photo-inks', {ariaHidden:'true'}, Array.from({length:5}, (_,i) =>
      h('span', {style:'background-color:#'+samples.subarray(i*3,i*3+3).toString('hex')})))
    meta.photoEssay = true
    tree.children = [
      h('div.photo-opening', [
        h('div.photo-note', [facts, heading, note, palette]),
        h('div.photo-lead', [preview, prints[0]]),
      ]),
      ...(prints.length > 1 ? [h('div.photo-sequence', prints.slice(1))] : []),
    ]
  }
}
