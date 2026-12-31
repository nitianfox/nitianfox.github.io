// 构建后离线检查。用 CMS 已有的 jsdom 解析页面，不执行站点脚本或访问外网。
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { join, sep } from 'node:path'

const { JSDOM } = createRequire(new URL('../cms/package.json', import.meta.url))('jsdom')
const read = path => readFileSync(path, 'utf8')
const data = name => JSON.parse(read(`src/data/${name}.json`))
const files = new Set(readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name).split(sep).slice(1).join('/')))
const pages = [...files].filter(path => path.endsWith('.html'))
const base = (process.env.BASE_PATH || '/').replace(/\/$/, '')
const xml = path => new JSDOM(read('dist/' + path), { contentType: 'text/xml' }).window.document
const sitemap = new Set([...xml('sitemap.xml').querySelectorAll('loc')].map(el => el.textContent))
const origin = new URL([...sitemap][0]).origin
const errors = new Set()
for (const [id, shot] of Object.entries(data('shots'))) {
    const source = readFileSync('public/gifs/' + id + '.gif')
    if (createHash('sha256').update(source).digest('hex') !== shot.hash)
        errors.add(id + ' 动图已更换，请运行 node script/prepare-shots.mjs 同步预览')
}
const expected = new Set()
const ids = new Map()
const archiveCategories = new Map()
const archiveLinks = []
if (JSON.parse(read('dist/build-info.json')).siteUrl !== origin)
    errors.add('构建信息和站点地图的域名不符')
const anchors = []
let checked = 0

function check(raw, from) {
    if (!raw || /^(data:|mailto:|tel:|blob:)/i.test(raw)) return
    const url = new URL(raw, origin + base + '/' + from)
    if (url.protocol === 'javascript:') errors.add(`${from} 含脚本链接`)
    if (url.origin !== origin) return
    if (base && !url.pathname.startsWith(base + '/')) errors.add(`${from} → ${raw} 缺少 BASE_PATH`)
    const path = decodeURIComponent(url.pathname.slice(base.length + 1))
    const file = files.has(path) ? path : join(path, 'index.html').split(sep).join('/')
    checked++
    if (!files.has(file)) errors.add(`${from} → ${raw}`)
    if (file.endsWith('archives/index.html') && url.searchParams.has('category'))
        archiveLinks.push([file, url.searchParams.get('category'), from])
    if (url.hash && file.endsWith('.html')) anchors.push([file, decodeURIComponent(url.hash.slice(1)), from])
}

for (const path of pages) {
    const doc = JSDOM.fragment(read('dist/' + path))
    ids.set(path, new Set([...doc.querySelectorAll('[id]')].map(el => el.id)))
    if (path.endsWith('archives/index.html')) {
        const articles = [...doc.querySelectorAll('#archive-content a[data-key]')]
        const categories = new Map()
        for (const row of articles) {
            const key = row.dataset.key
            categories.set(key, (categories.get(key) ?? 0) + 1)
        }
        archiveCategories.set(path, categories)
        const filters = [...doc.querySelectorAll('#category-sidebar button[data-filter]')]
        if (new Set(filters.map(el => el.dataset.filter)).size !== categories.size + 1)
            errors.add(path + ' 分类与筛选按钮不一致')
        for (const button of filters) {
            const key = button.dataset.filter
            const count = key ? categories.get(key) : articles.length
            if (Number(button.querySelector('span')?.textContent) !== count)
                errors.add(path + ' 分类计数不符 ' + key)
        }
        const prefix = base + '/' + path.replace(/archives\/index\.html$/, 'blog/')
        const urls = new Set(articles.map(a => new URL(a.getAttribute('href'), origin).pathname))
        const posts = [...sitemap].map(url => new URL(url).pathname).filter(url => url.startsWith(prefix))
        if (urls.size !== articles.length || urls.size !== posts.length || posts.some(url => !urls.has(url)))
            errors.add(path + ' 归档文章与站点地图不一致')
    }
    if (!doc.querySelector('title')?.textContent || !doc.querySelector('meta[name=description]')?.content)
        errors.add(`${path} 缺标题或描述`)
    if (doc.querySelectorAll('h1').length !== 1) errors.add(`${path} 主标题数量异常`)
    if (doc.querySelector('img:not([alt])')) errors.add(`${path} 缺 alt`)
    if (!doc.querySelector('meta[name=robots]')?.content.includes('noindex')) {
        const url = origin + base + '/' + path.replace(/index\.html$/, '')
        expected.add(url)
        if (doc.querySelector('link[rel=canonical]')?.getAttribute('href') !== url)
            errors.add(`${path} canonical 不符`)
        if (!sitemap.has(url)) errors.add(`${path} 不在站点地图`)
    }
    for (const attr of ['href', 'src', 'poster', 'data-src', 'data-pagefind-script',
                        'data-thumb', 'data-article-url', 'data-project-url', 'data-project-image']) {
        for (const el of doc.querySelectorAll('[' + attr + ']')) check(el.getAttribute(attr), path)
    }
    // 手记未选中的照片与随机作品缩略图只在脚本运行后进入 src / href。
    for (const el of doc.querySelectorAll('[data-scenes]')) {
        for (const frame of JSON.parse(el.dataset.scenes)) {
            for (const field of ['href', 'image', 'to', 'design']) {
                if (!frame[field]) errors.add(path + ' 手记缺少 ' + field)
                else check(frame[field], path)
            }
        }
    }
    for (const el of doc.querySelectorAll('[data-pool]')) {
        for (const [href, , thumbnail] of JSON.parse(el.dataset.pool)) {
            if (!href || !thumbnail) errors.add(path + ' 随机作品缺少链接或封面')
            check(href, path)
            check(thumbnail, path)
        }
    }
    for (const el of doc.querySelectorAll('[srcset]')) {
        if (!el.srcset.startsWith('data:')) for (const item of el.srcset.split(',')) check(item.trim().split(/\s+/)[0], path)
    }
    for (const el of doc.querySelectorAll('meta[property="og:image"]')) check(el.content, path)
    for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) JSON.parse(el.textContent)
}
for (const [file, value, from] of archiveLinks)
    for (const key of value.split(','))
        if (!archiveCategories.get(file)?.has(key === 'Site' ? '建站' : key))
            errors.add(from + ' 指向未知分类 ' + key)
for (const [target, id, from] of anchors)
    if (!ids.get(target)?.has(id)) errors.add(`${from} → ${target}#${id}`)
for (const url of sitemap) if (!expected.has(url)) errors.add(`站点地图多余地址 ${url}`)
for (const el of xml('rss.xml').querySelectorAll('channel > link, item > link')) check(el.textContent, 'rss.xml')
for (const file of files) {
    if (!file.endsWith('.css')) continue
    for (const match of read('dist/' + file).matchAll(/url\(\s*["']?([^"')\s]+)/g)) check(match[1], file)
}
const { categories, total } = data('portfolio')
const works = categories.flatMap(c => c.works)
if (total !== works.length || total !== new Set(works.map(w => w.slug)).size ||
    categories.some(c => c.count !== c.works.length)) errors.add('作品计数或 slug 异常')
for (const w of works) {
    check(base + '/blog/' + w.slug + '/', 'portfolio.json')
    if (w.cover) check(base + w.cover, 'portfolio.json')
}
for (const b of data('boards').items) {
    check(base + b.file, 'boards.json')
    check(base + '/blog/' + b.workSlug + '/', 'boards.json')
}
for (const group of data('photos').groups) {
    check(base + '/blog/' + group.slug + '/', 'photos.json')
    for (const image of group.images) check(base + image.src, 'photos.json')
}
for (const file of ['pagefind/pagefind.js', 'robots.txt', '_headers', 'build-info.json'])
    if (!files.has(file)) errors.add(`缺少 ${file}`)
console.log(`${pages.length} 页 · ${sitemap.size} 个索引地址 · ${checked} 处站内引用 · ${errors.size} 项异常`)
if (errors.size) {
    for (const error of errors) console.error(error)
    process.exitCode = 1
}
