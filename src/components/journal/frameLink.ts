// 只在图像和落点确定后启用。换图后不再显示上一张的异步复制结果。
export function frameLink(container: HTMLElement) {
  const button = container.querySelector<HTMLButtonElement>('[data-frame-link]')!
  const status = button.querySelector('span')!
  let timer = 0
  return (href?: string) => {
    clearTimeout(timer)
    status.textContent = ''
    button.hidden = !href
    button.onclick = href ? async function copy() {
      try {
        await navigator.clipboard.writeText(href)
        if (button.onclick !== copy || !button.isConnected) return
        status.textContent = button.dataset.done!
        timer = window.setTimeout(() => { status.textContent = '' }, 1800)
      } catch {
        if (button.onclick === copy && button.isConnected) window.prompt(button.dataset.manual, href)
      }
    } : null
  }
}
