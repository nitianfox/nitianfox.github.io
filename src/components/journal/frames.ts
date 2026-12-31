import { getImage } from 'astro:assets'
import { contentImages } from '@utils/contentImages'
import { photoPreview } from '@utils/photoPreview'
import { baseUrl, getRelativeLocaleUrl } from '@utils/urlUtils'
import photos from '@/data/photos.json'
import { scenes } from './scenes'
import { sets, notes } from './views'

// 清单决定顺序和公开图。仅在文章与公开副本一致时生成小底片。
export async function frames(lang: string) {
  const en = lang === 'en'
  const blog = (id: string) => getRelativeLocaleUrl(lang, '/blog/' + id + '/')
  return Promise.all(photos.groups.flatMap(group => group.images.map(async (image, i) => {
    const { slug, date } = group
    const scene = scenes.find(s => s[0] === slug)
    const src = baseUrl(image.src)
    const preview = await photoPreview(image.src)
    const file = contentImages[image.src.replace(/^\/photos\//, '/src/content/blog/')]
    const thumb = file && preview.src !== src
      ? (await getImage({src:file, width:144, height:96, fit:'cover', format:'webp', quality:73})).src
      : preview.src
    const project = scene?.[4]
    const pairing = project && {
      title: notes[project][en ? 'en' : 'zh'][0],
      href: blog('works/' + project),
      src: (await getImage({
        src: contentImages['/src/content/blog/works/' + project + '/' + sets[project][0][0] + '.jpg'],
        width:1200, format:'webp'
      })).src,
    }
    const title = seriesTitle(group,lang)
    const caption = en ? title + (group.images.length > 1 ? ' · ' + (i + 1) : '') : image.caption
    return {slug, date, title, caption, first:i === 0, href:blog(slug), src, thumb, pairing}
  })))
}

const english: Record<string,string> = {
  'photo-261004':'Rain', 'photo-260823':'Budgies', 'photo-260302':'City walls',
  'photo-241222':'Snow', 'photo-241105':'Flowers and leaves',
  'photo-240320':'Butterflies and birds', 'photo-230715':'Botanical studies',
}

export function seriesTitle(group: { slug:string, title:string }, lang:string) {
  if (lang !== 'en') return group.title
  return scenes.find(s => s[0] === group.slug)?.[1] || english[group.slug] || group.title
}

// 只有在该语言确实生成了图文页时才加锚点。首张仍从页首进入。
export function photoLink(lang: string, entries: {id:string, rendered?:{metadata?:{frontmatter?:Record<string, unknown>}}}[]) {
  const essays = new Set(entries.filter(p=>p.rendered?.metadata?.frontmatter?.photoEssay === true).map(p=>p.id))
  return (slug:string, src:string, first:boolean) => {
    const name = src.match(/\/(\d+)\.jpg$/)?.[1]
    const anchor = !first && name && essays.has(slug) ? '#print-'+name : ''
    return getRelativeLocaleUrl(lang, '/blog/'+slug+'/') + anchor
  }
}
