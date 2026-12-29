// 等待新图解码后再交换。连续点击只响应最后一次，旧图在过渡期间保留。
const pending = new WeakMap<HTMLElement, HTMLImageElement>()
export async function reveal(
  frame: HTMLElement, src: string, alt: string, button: HTMLElement, update: () => void,
) {
  const next = new Image()
  next.alt = alt
  next.src = src
  pending.set(frame, next)
  try {
    await next.decode()
  } catch {
    if (pending.get(frame) === next) {
      const status = frame.closest('[data-scenes], [data-angles], [data-plate]')?.querySelector('[data-load-error]')
      if (status) status.textContent = document.documentElement.lang === 'en'
        ? 'Could not load this image. Try again.' : '图片未加载，请重试。'
    }
    return
  }
  if (!frame.isConnected || pending.get(frame) !== next) return
  const status = frame.closest('[data-scenes], [data-angles], [data-plate]')?.querySelector('[data-load-error]')
  if (status) status.textContent = ''
  const old = frame.querySelector('img:last-of-type')
  old?.setAttribute('aria-hidden', 'true')
  frame.append(next)
  update()
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !next.animate) {
    old?.remove()
    return
  }
  const rect = frame.getBoundingClientRect()
  const origin = button.getBoundingClientRect()
  const x = origin.x + origin.width / 2 - rect.x
  const y = origin.y + origin.height / 2 - rect.y
  const radius = Math.hypot(Math.max(x, rect.width-x), Math.max(y, rect.height-y))
  const circle = (r: number) => `circle(${r}px at ${x}px ${y}px)`
  const anim = next.animate({ clipPath: [circle(0), circle(radius)] },
    { duration: 530, easing: 'cubic-bezier(.32,0,.18,1)' })
  anim.onfinish = anim.oncancel = () => old?.remove()
}
