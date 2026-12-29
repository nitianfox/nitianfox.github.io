import portfolio from '@/data/portfolio.json'

export const defaultSort = portfolio.defaultSort ?? 'weight'

// 作品集页默认按权重排（由 src/data/portfolio.json 的 defaultSort 决定），
// 服务端就按这个顺序渲染，避免首屏先按时间排再被脚本重排造成的跳动。
export const categories = portfolio.categories.map((cat) => ({
    ...cat,
    works: [...cat.works].sort((a, b) => {
        if (defaultSort === 'weight') {
            const dw = (b.weight ?? 0) - (a.weight ?? 0);
            if (dw) return dw;
        }
        return String(b.doneDate ?? '').localeCompare(String(a.doneDate ?? ''));
    }),
}));
