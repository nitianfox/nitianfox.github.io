import { lockPageScroll, unlockPageScroll } from '@utils/scrollLock'

export function setupRoom() {
  const element = document.querySelector<HTMLDialogElement>('#light-room')
  if (!element || element.dataset.ready || !element.showModal) return
  const room = element
  room.dataset.ready = '1'
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => room.querySelector<T>(selector)!
  const strip = find('.film')
  const cells = Array.from(strip.querySelectorAll<HTMLButtonElement>('button'))
  const mount = find('.mount')
  const pair = find<HTMLButtonElement>('[data-pair]')
  const full = find<HTMLButtonElement>('[data-full]')
  const design = find<HTMLAnchorElement>('[data-design]')
  const article = find<HTMLAnchorElement>('[data-article]')
  const notice = find('.notice')
  const reduced = matchMedia('(prefers-reduced-motion:reduce)')
  const en = room.dataset.en === 'true'
  const number = (n: number) => String(n).padStart(2,'0')
  let current = -1, requested = -1, sequence = 0, busyTimer = 0
  let compare = false, locked = false
  let opener: HTMLElement | undefined
  let start: PointerEvent | undefined
  let remaining: number[] = []

  // 仅在打开后装载近处的底片。横向滚动只移动底片，按下才换图。
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (!isIntersecting) continue
      const cell = target as HTMLButtonElement
      cell.querySelector('img')!.src = cell.dataset.thumb!
      observer.unobserve(cell)
    }
  }, {root:strip, rootMargin:'0px 120px'})
  function center(index: number, instant = false) {
    const cell = cells[index]
    const offset = cell.getBoundingClientRect().left - strip.getBoundingClientRect().left
    strip.scrollTo({ left:strip.scrollLeft + offset + (cell.offsetWidth-strip.clientWidth)/2,
      behavior: reduced.matches || instant ? 'instant' : 'smooth' })
  }
  function randomIndex() {
    remaining = remaining.filter(n => n !== requested && n !== current)
    if (!remaining.length) remaining = cells.map((_,i)=>i).filter(n=>n!==current && n!==requested)
    return remaining.splice(Math.floor(Math.random()*remaining.length),1)[0] ?? Math.max(current, 0)
  }
  async function load(src: string, alt: string) {
    const image = new Image()
    image.draggable = false
    image.alt = alt
    image.src = src
    await image.decode()
    return image
  }
  async function show(index: number, paired = compare) {
    // 旧图即使更晚解码完成，也不能覆盖最后一次选择。
    const ticket = ++sequence
    requested = (index+cells.length) % cells.length
    const next = cells[requested]
    const data = next.dataset
    const caption = next.getAttribute('aria-label')!
    const withProject = paired && !!data.projectUrl
    clearTimeout(busyTimer)
    notice.textContent = ''
    mount.setAttribute('aria-busy','true')
    busyTimer = window.setTimeout(()=>{ notice.textContent = en ? 'Loading…' : '显影中…' },340)
    try {
      const [photo, work] = await Promise.all([
        requested === current ? find<HTMLImageElement>('.negative img') : load(data.src!, caption),
        withProject ? load(data.projectImage!, data.projectName!) : null,
      ])
      if (!room.open || ticket !== sequence) return
      const initial = current < 0
      if (!initial) {
        cells[current].removeAttribute('aria-current')
        cells[current].tabIndex = -1
      }
      current = requested
      compare = withProject
      next.setAttribute('aria-current','true')
      next.tabIndex = 0
      mount.classList.toggle('paired',compare)
      find('.negative').replaceChildren(photo)
      find('.print-pair').replaceChildren(...(work ? [work] : []))
      find('.position').textContent = number(current+1) + ' / ' + number(cells.length)
      const date = find<HTMLTimeElement>('time')
      date.dateTime = data.date!
      date.textContent = data.date!.replaceAll('-','.')
      article.href = data.articleUrl!
      article.querySelector('span')!.textContent = caption
      if (data.projectUrl) {
        design.href = data.projectUrl
        design.querySelector('span')!.textContent = data.projectName!
      }
      if ((!data.projectUrl && document.activeElement === pair) ||
          (!withProject && document.activeElement === design)) full.focus({preventScroll:true})
      pair.hidden = !data.projectUrl
      pair.setAttribute('aria-pressed',String(compare))
      design.hidden = !compare
      if (strip.contains(document.activeElement)) next.focus({preventScroll:true})
      center(current, initial)
      if (!reduced.matches) mount.animate?.([{opacity:.5,filter:'brightness(1.25)'},{opacity:1,filter:'none'}],{duration:270,easing:'ease-out'})
    } catch {
      if (ticket !== sequence) return
      notice.textContent = en ? 'Image unavailable. Try another frame.' : '图片未加载，请重试或切换照片。'
      return
    } finally {
      if (ticket === sequence) {
        clearTimeout(busyTimer)
        mount.setAttribute('aria-busy','false')
      }
    }
    notice.textContent = ''
  }
  function toggleFull() {
    if (strip.contains(document.activeElement) || find('.legend').contains(document.activeElement))
      full.focus({preventScroll:true})
    const active = room.classList.toggle('full')
    full.setAttribute('aria-pressed',String(active))
    if (!active && current >= 0) center(current,true)
  }
  function close(restore = true) {
    if (!locked) return
    start = undefined
    sequence++
    clearTimeout(busyTimer)
    room.close()
    locked = false
    observer.disconnect()
    unlockPageScroll()
    if (restore && opener?.isConnected) opener.focus({preventScroll:true})
    cells[current]?.removeAttribute('aria-current')
    if (current >= 0) cells[current].tabIndex = -1
    current = -1
    compare = false
    mount.classList.remove('paired')
    room.classList.remove('full')
    full.setAttribute('aria-pressed','false')
    pair.hidden = design.hidden = true
    article.removeAttribute('href')
    for (const selector of ['.negative','.print-pair','.position','time','[data-article] span']) find(selector).replaceChildren()
  }
  document.querySelectorAll<HTMLButtonElement>('button[data-room]').forEach(trigger => {
    trigger.disabled = false
    trigger.hidden = false
    trigger.onclick = () => {
      opener = trigger
      const key = trigger.dataset.room
      const index = key === 'random' ? randomIndex() : cells.findIndex(c => c.dataset.slug===key || c.dataset.src===key)
      if (index < 0) return
      locked = true
      lockPageScroll()
      room.showModal()
      center(index,true)
      for (const cell of cells) if (!cell.querySelector('img')!.hasAttribute('src')) observer.observe(cell)
      show(index,trigger.hasAttribute('data-compare'))
    }
  })
  cells.forEach((cell,index)=>cell.onclick=()=>show(index))
  find('[data-random]').onclick = () => show(randomIndex())
  pair.onclick = () => show(current,!compare)
  full.onclick = toggleFull
  find('[data-leave]').onclick = () => close()
  room.querySelectorAll<HTMLButtonElement>('[data-turn]').forEach(btn=>{
    btn.onclick = () => show(requested + Number(btn.dataset.turn))
  })
  room.oncancel = e => { e.preventDefault(); close() }
  room.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key==='ArrowRight' || e.key==='ArrowLeft') show(requested + (e.key==='ArrowRight'?1:-1))
    else if (e.key==='Home' || e.key==='End') show(e.key==='Home'?0:cells.length-1)
    else if (e.key==='Tab') {
      const focusable = Array.from(room.querySelectorAll<HTMLElement>('button:not([tabindex="-1"]),a[href]'))
        .filter(el=>el.getClientRects().length)
      const i = focusable.indexOf(document.activeElement as HTMLElement)
      focusable[(i+(e.shiftKey?-1:1)+focusable.length)%focusable.length].focus({preventScroll:true})
    } else return
    e.preventDefault()
  }
  mount.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) {start = undefined; return}
    start = e
    mount.setPointerCapture(e.pointerId)
  }
  mount.onpointercancel = () => {start = undefined}
  mount.onpointerup = e => {
    if (start?.pointerId !== e.pointerId) return
    const dx = e.clientX-start.clientX, dy = e.clientY-start.clientY
    start = undefined
    if (Math.abs(dx)>40 && Math.abs(dx)>1.6*Math.abs(dy)) show(requested+(dx<0?1:-1))
    else if (Math.hypot(dx,dy)<8) toggleFull()
  }
  document.addEventListener('astro:before-swap',()=>close(false),{once:true})
}
