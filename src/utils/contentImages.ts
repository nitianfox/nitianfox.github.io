/**
 * 内容目录里的图片：分享图、摄影与作品卡片共用同一份构建期清单。
 * caseSensitive: false 只用于“发现”图片：Vite 的 glob 默认大小写敏感，
 * `.JPG` / `.PNG` 这类大写后缀会被整体漏掉，导致这些文章缺 og:image。
 * 下面的查找仍是精确匹配（key 为磁盘真实文件名），大小写不同即不同文件。
 */
export const contentImages = import.meta.glob<ImageMetadata>(
    '/src/content/blog/**/*.{png,jpg,jpeg,webp,avif,gif}',
    { import: 'default', eager: true, caseSensitive: false },
)
