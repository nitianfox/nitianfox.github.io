// 一次切换的照片与作品在同一帧显示。等全部解码成功，再更新图、图注和去向。
const pending = new WeakMap<HTMLElement, HTMLImageElement>()
interface Panel { frame: HTMLElement; src: string; alt: string }

export async function reveal(
  frame: HTMLElement, src: string, alt: string, button: HTMLElement, update: () => void,
  paired?: Panel,
) {
  const panels = [{frame,src,alt}, ...(paired ? [paired] : [])].map(item => {
    const image = new Image()
    image.alt = item.alt
    image.src = item.src
    return {frame:item.frame,image}
  })
  const key = panels[0].image
  pending.set(frame, key)
  const status = frame.closest('[data-scenes], [data-angles], [data-plate]')?.querySelector('[data-load-error]')
  try {
    await Promise.all(panels.map(p => p.image.decode()))
  } catch {
    if (pending.get(frame) === key && status) {
      status.textContent = document.documentElement.lang === 'en'
        ? 'Could not load this image. Try again.' : '图片未加载，请重试。'
    }
    return
  }
  if (!frame.isConnected || pending.get(frame) !== key) return
  if (status) status.textContent = ''
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  for (const {frame:panel, image} of panels) {
    const old = panel.querySelector('img:last-of-type')
    old?.setAttribute('aria-hidden', 'true')
    panel.append(image)
    if (reduced || !image.animate) {
      old?.remove()
      continue
    }
    const rect = panel.getBoundingClientRect()
    const origin = button.getBoundingClientRect()
    // 小样在主图下方时，扩散从临近的画面边缘开始。
    const x = origin.x + origin.width / 2 - rect.x
    const y = origin.y + origin.height / 2 - rect.y
    const cx = paired ? Math.max(0,Math.min(rect.width,x)) : x
    const cy = paired ? Math.max(0,Math.min(rect.height,y)) : y
    const radius = Math.hypot(Math.max(cx, rect.width-cx), Math.max(cy, rect.height-cy))
    const circle = (r: number) => `circle(${r}px at ${cx}px ${cy}px)`
    const anim = image.animate({ clipPath: [circle(0), circle(radius)] },
      { duration: 530, easing: 'cubic-bezier(.32,0,.18,1)' })
    anim.onfinish = anim.oncancel = () => old?.remove()
  }
  update()
}
