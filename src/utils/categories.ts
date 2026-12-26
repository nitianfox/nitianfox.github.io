// 同一分类的历史中英文链接都可打开，显示文案与 URL 分开维护。
const labels = new Map([
    ['动画', 'Animation'], ['场景动画', 'Scene animation'], ['展板', 'Boards'],
    ['平面', 'Graphics'], ['建模渲染', '3D & rendering'], ['摄影', 'Photography'],
    ['建站', 'Site'], ['undefined', 'Uncategorized'],
])

export function categoryKey(name?: string) {
    return name === 'Site' ? '建站' : name || 'undefined'
}

export function categoryLabel(key: string, lang: string) {
    if (lang === 'en') return labels.get(key) ?? key
    return key === 'undefined' ? '未分类' : key
}

export function categoryPath(name?: string) {
    return '/archives/?category=' + encodeURIComponent(categoryKey(name))
}
