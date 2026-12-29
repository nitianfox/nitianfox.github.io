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
    const title = en ? (scene?.[1] || english[slug] || group.title) : group.title
    const caption = en ? title + (group.images.length > 1 ? ' · ' + (i + 1) : '') : image.caption
    return {slug, date, title, caption, first:i === 0, href:blog(slug), src, thumb, pairing}
  })))
}

const english: Record<string,string> = {
  'photo-261004':'Rain', 'photo-260823':'Budgies', 'photo-260302':'City walls',
  'photo-241222':'Snow', 'photo-241105':'Flowers and leaves',
  'photo-240320':'Butterflies and birds', 'photo-230715':'Botanical studies',
}
