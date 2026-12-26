// 构建后离线检查。用 CMS 已有的 jsdom 解析页面，不执行站点脚本或访问外网。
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
const expected = new Set()
const ids = new Map()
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
    if (url.hash && file.endsWith('.html')) anchors.push([file, decodeURIComponent(url.hash.slice(1)), from])
}

for (const path of pages) {
    const doc = JSDOM.fragment(read('dist/' + path))
    ids.set(path, new Set([...doc.querySelectorAll('[id]')].map(el => el.id)))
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
    for (const attr of ['href', 'src', 'poster', 'data-src', 'data-pagefind-script']) {
        for (const el of doc.querySelectorAll('[' + attr + ']')) check(el.getAttribute(attr), path)
    }
    for (const el of doc.querySelectorAll('[srcset]')) {
        if (!el.srcset.startsWith('data:')) for (const item of el.srcset.split(',')) check(item.trim().split(/\s+/)[0], path)
    }
    for (const el of doc.querySelectorAll('meta[property="og:image"]')) check(el.content, path)
    for (const el of doc.querySelectorAll('script[type="application/ld+json"]')) JSON.parse(el.textContent)
}
for (const [target, id, from] of anchors)
    if (!ids.get(target)?.has(id)) errors.add(`${from} → ${target}#${id}`)
for (const url of sitemap) if (!expected.has(url)) errors.add(`站点地图多余地址 ${url}`)
for (const el of xml('rss.xml').querySelectorAll('item > link')) check(el.textContent, 'rss.xml')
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
