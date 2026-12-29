import { registerPageInit } from '@utils/pageInit'

const byId = (id: string) => document.getElementById(id)!
const clamp = (n: number, max: number) => Math.max(0, Math.min(n, max))
const read = (key: string) => {
  try { return localStorage.getItem(key) || '' } catch { return '' }
}
const save = (key: string, value: string) => {
  try { localStorage.setItem(key, value) } catch { /* 仅本次有效 */ }
}

// 长按只打开，不在松手时执行第二个动作。划过按钮、页面滚动均不改变偏好。
function bindTrigger(button: HTMLElement, reveal?: (keyboard: boolean) => void, close?: () => void) {
  let timer = 0, blocked = false
  let start: PointerEvent | undefined
  const cancel = () => {
    clearTimeout(timer)
    if (start) blocked = true
    start = undefined
  }
  button.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return
    cancel()
    blocked = false
    start = event
    button.setPointerCapture(event.pointerId)
    if (reveal) timer = window.setTimeout(() => {
      blocked = true
      reveal(false)
    }, 430)
  }
  button.onpointermove = event => {
    if (start?.pointerId !== event.pointerId) return
    if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 9) cancel()
  }
  button.onpointerup = event => {
    if (start?.pointerId !== event.pointerId) return
    clearTimeout(timer)
    start = undefined
    if (!blocked && event.pointerType === 'touch') {
      blocked = true
      button.click()
    }
  }
  button.onlostpointercapture = button.onpointercancel = cancel
  button.addEventListener('click', event => {
    if (blocked && event.detail > 0) {
      event.preventDefault()
      event.stopImmediatePropagation()
    } else if (button.getAttribute('aria-expanded') === 'true') close?.()
  }, true)
  if (!reveal) return
  button.oncontextmenu = e => { e.preventDefault(); cancel(); reveal(false) }
  button.addEventListener('keydown', e => {
    if ((e.shiftKey && (e.key === 'Enter' || e.key === 'F10')) || e.key === 'ContextMenu') {
      e.preventDefault()
      reveal(true)
    }
  })
  window.addEventListener('blur', cancel)
  document.addEventListener('astro:before-swap', cancel)
}

// 只有露出后的拨轮响应水平操作。指针取消时回到原值。
function drag(track: HTMLElement, begin: () => void, move: (dx: number, x: number) => void,
              finish: (commit: boolean) => void) {
  let start: PointerEvent | undefined
  let moved = false
  track.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return
    // 在起始色块上捕获，轻点仍命中色块，快拨出界也能收到松手事件。
    const target = (e.target as Element).closest('button') || track
    target.setPointerCapture(e.pointerId)
    start = e
    moved = false
    begin()
  }
  track.onpointermove = e => {
    if (!start || start.pointerId !== e.pointerId) return
    const dx = e.clientX - start.clientX
    if (!moved && Math.abs(dx) < 4) return
    moved = true
    move(dx, e.clientX)
  }
  function stop(commit = false) {
    if (!start) return
    start = undefined
    if (moved) finish(commit)
  }
  const end = (event: PointerEvent) => {
    if (start?.pointerId === event.pointerId) stop(event.type === 'pointerup')
  }
  track.onpointercancel = track.onpointerup = track.onlostpointercapture = end
  track.addEventListener('click', e => {
    if (moved && e.detail) e.stopImmediatePropagation()
  }, true)
  return stop
}

function time(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

// 复用 MusicPlayer 原有的音频实例，换页不重建播放器或重新绑定事件。
export function connectStudio(audio: HTMLAudioElement, music: HTMLElement) {
  const theme = byId('themeToggle')
  const palette = byId('palette-dial')
  const deck = byId('tape-deck')
  const system = byId('system-mode')
  const chips = Array.from(palette.querySelectorAll<HTMLButtonElement>('[data-tone]'))
  const root = document.documentElement
  const preference = matchMedia('(prefers-color-scheme: dark)')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const slider = byId('bgm-volume') as HTMLInputElement
  const muteButton = byId('mute-button')
  const jog = byId('jog')
  const tracks = Array.from(deck.querySelectorAll<HTMLElement>('[data-track]'))
  const switches = deck.querySelectorAll<HTMLButtonElement>('[data-step-track]')
  const status = byId('track-status')
  const savedTrack = read('ntfox-track')
  let current = Math.max(0, tracks.findIndex(t => t.dataset.track === savedTrack))
  let en = false
  let active: HTMLElement | undefined
  let mode = read('theme')
  if (mode !== 'dark' && mode !== 'light') mode = 'system'
  let tone = Math.max(0, chips.findIndex(b => b.dataset.tone === root.dataset.tone))
  const text = (zh: string, english: string) => en ? english : zh
  function paint(index: number) {
    const selected = chips[index]
    root.dataset.tone = selected.dataset.tone!
    palette.style.setProperty('--turn', selected.style.getPropertyValue('--angle'))
    chips.forEach(b => b.setAttribute('aria-pressed', String(b === selected)))
    const dark = mode === 'dark' || (mode === 'system' && preference.matches)
    root.classList.toggle('system-theme', mode === 'system')
    root.classList.toggle('dark', dark)
    if (dark) root.dataset.theme = 'dark'
    else delete root.dataset.theme
    theme.dataset.mode = mode
    system.setAttribute('aria-pressed', String(mode === 'system'))
    const state = dark ? text('深色', 'Dark') : text('浅色', 'Light')
    theme.setAttribute('aria-label', text('切换明暗模式，', 'Switch appearance, ') + state + ' · ' + selected.getAttribute('aria-label'))
  }
  function choose(index: number) {
    tone = (index + chips.length) % chips.length
    paint(tone)
    save('ntfox-tone', chips[tone].dataset.tone!)
  }
  const currentMode = () => root.classList.contains('dark') ? 'dark' : 'light'
  function changeMode(next: string) {
    mode = next
    save('theme', mode)
    paint(tone)
  }
  theme.onclick = () => changeMode(currentMode() === 'dark' ? 'light' : 'dark')
  system.onclick = () => changeMode(mode === 'system' ? currentMode() : 'system')
  preference.addEventListener('change', () => paint(tone))
  chips.forEach((button, index) => {
    button.onclick = () => choose(index)
    button.onkeydown = e => {
      if (!['ArrowRight', 'ArrowLeft'].includes(e.key)) return
      e.preventDefault()
      choose(index + (e.key === 'ArrowRight' ? 1 : -1))
      chips[tone].focus()
    }
  })
  let preview = tone
  const cancelColor = drag(palette.querySelector<HTMLElement>('.rim')!, () => { preview = tone }, (_, x) => {
    const distance = (b: HTMLElement) => Math.abs(b.getBoundingClientRect().left + b.offsetWidth / 2 - x)
    const index = chips.indexOf(chips.reduce((a,b) => distance(a) < distance(b) ? a : b))
    if (preview !== index) paint(preview = index)
  }, commit => commit ? choose(preview) : paint(tone))

  // 音量和磁带位置彼此独立。部分移动设备只允许用硬件键调音量。
  try { audio.volume = .25 } catch {}
  const fixed = audio.volume !== .25
  const saved = read('ntfox-volume')
  let percent = /^([0-9]{1,2}|100)$/.test(saved) ? Number(saved) : 25
  let previous = Number(read('ntfox-before-mute'))
  if (!Number.isInteger(previous) || previous < 1 || previous > 100) previous = 25
  if (percent) previous = percent
  function volume(value: number, remember = true) {
    percent = clamp(value, 100)
    if (!fixed) audio.volume = percent / 100
    audio.muted = percent === 0
    music.toggleAttribute('data-muted', audio.muted)
    muteButton.setAttribute('aria-pressed', String(audio.muted))
    slider.hidden = fixed
    slider.value = String(percent)
    const level = fixed ? text('请用设备音量键', 'Device volume keys') : percent + '%'
    deck.toggleAttribute('data-fixed', fixed)
    music.setAttribute('aria-label', text('背景音乐，', 'Background music, ') + (audio.muted ? text('静音','Muted') : level))
    if (remember) {
      if (percent) previous = percent
      save('ntfox-volume', String(percent))
      save('ntfox-before-mute', String(previous))
    }
  }
  const mute = () => volume(audio.muted ? previous : 0)
  muteButton.onclick = mute
  slider.oninput = () => volume(slider.valueAsNumber, false)
  slider.onchange = () => volume(slider.valueAsNumber)

  const duration = () => Number.isFinite(audio.duration) ? audio.duration : 0
  let cue: number | undefined
  let origin = 0
  let pending: number | undefined
  let request: AbortController | undefined
  let localUrl: string | undefined
  function announce() {
    const name = tracks[current]
    status.textContent = (en ? name.dataset.en : name.dataset.zh) || ''
  }
  function selectTrack(index: number, play: boolean, initial = false) {
    request?.abort()
    request = undefined
    pending = undefined
    cue = undefined
    deck.removeAttribute('data-error')
    if (localUrl) URL.revokeObjectURL(localUrl)
    localUrl = undefined
    current = (index + tracks.length) % tracks.length
    tracks.forEach((t, i) => t.classList.toggle('lit', i === current))
    const track = tracks[current]
    if (!initial) save('ntfox-track', track.dataset.track!)
    audio.preload = deck.hidden ? 'none' : 'metadata'
    audio.src = track.dataset.src!
    if (play) audio.play().catch(() => {})
    announce()
    display()
  }
  // 一些触屏浏览器在快速横拨后会省略下一次 click，复用顶栏的触摸松手与去重逻辑。
  for (const key of [...switches, system, muteButton]) bindTrigger(key)
  switches.forEach(b => {
    b.onclick = () => selectTrack(current + Number(b.dataset.stepTrack), !audio.paused)
  })
  audio.addEventListener('ended', () => selectTrack(current + 1, true))
  selectTrack(current, false, true)
  function display() {
    if (deck.hidden) return
    const length = duration()
    const seconds = cue ?? pending ?? audio.currentTime
    const stamp = time(seconds) + ' / ' + (length ? time(length) : '–:––')
    deck.style.setProperty('--progress', String(length ? clamp(seconds / length, 1) : 0))
    jog.setAttribute('aria-busy', String(pending !== undefined))
    jog.setAttribute('aria-valuetext', stamp)
    jog.setAttribute('aria-valuenow', String(Math.floor(seconds)))
    jog.setAttribute('aria-valuemax', String(Math.floor(length)))
    jog.setAttribute('aria-disabled', String(!length))
    deck.style.setProperty('--spin', reduced.matches && cue === undefined ? '0deg' : -seconds * 12 + 'deg')
  }
  // 个别镜像返回完整 MP3（HTTP 200），浏览器能读出时长却无法按字节定位。
  // 仅在实际定位且无可用范围时读取本站原文件，重复拨动共用同一请求。
  async function seek(seconds: number) {
    if (!duration()) return
    deck.removeAttribute('data-error')
    const target = clamp(seconds, Math.max(0, duration() - .1))
    // 暂停时连续改写 currentTime 可能让浏览器一直停留在 seeking。
    // 记录最后的目标，等上一轮定位完成后再提交。
    if (audio.seeking || pending !== undefined) {
      pending = target
      display()
      return
    }
    const ranges = audio.seekable
    if ((ranges.length && ranges.end(ranges.length - 1) >= target) || audio.src.startsWith('blob:')) {
      audio.currentTime = target
    } else {
      pending = target
      display()
      const controller = request = new AbortController()
      try {
        const response = await fetch(audio.src, { mode: 'same-origin', signal: controller.signal })
        if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) throw new Error()
        const blob = await response.blob()
        if (request !== controller) return
        const resume = !audio.paused
        localUrl = URL.createObjectURL(blob)
        audio.src = localUrl
        audio.preload = 'metadata'
        audio.currentTime = pending
        if (resume) audio.play().catch(() => {})
      } catch {
        if (!controller.signal.aborted) {
          deck.toggleAttribute('data-error', true)
          status.textContent = text('定位失败', 'Seek failed')
        }
      } finally {
        if (request === controller) {
          pending = undefined
          request = undefined
        }
      }
    }
    display()
  }
  audio.addEventListener('seeked', () => {
    if (audio.seeking || request || pending === undefined) return
    const target = pending
    pending = undefined
    if (Math.abs(audio.currentTime - target) > .01) seek(target)
  })
  for (const event of ['durationchange','timeupdate','loadedmetadata','seeked']) audio.addEventListener(event, display)
  const cancelSeek = drag(jog, () => { origin = pending ?? audio.currentTime }, dx => {
    if (duration()) cue = clamp(origin + dx * .4, duration())
    display()
  }, commit => {
    const target = cue
    cue = undefined
    if (commit && target !== undefined) seek(target)
    else display()
  })
  jog.onkeydown = e => {
    const steps: Record<string, number> = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }
    if (e.key === 'Home') seek(0)
    else if (e.key === 'End') seek(duration())
    else if (steps[e.key]) seek((pending ?? audio.currentTime) + steps[e.key])
    else return
    e.preventDefault()
  }

  function close(restore = false) {
    if (!active) return
    const trigger = active
    active = undefined
    trigger.setAttribute('aria-expanded', 'false')
    palette.hidden = deck.hidden = true
    cancelColor()
    cancelSeek()
    if (restore) trigger.focus({preventScroll:true})
  }
  function reveal(trigger: HTMLElement, keyboard: boolean) {
    close()
    active = trigger
    const panel = trigger === theme ? palette : deck
    trigger.setAttribute('aria-expanded', 'true')
    panel.hidden = false
    const rect = trigger.getBoundingClientRect()
    const center = rect.left + rect.width / 2
    const margin = panel.offsetWidth / 2 + 9
    panel.style.setProperty('--shift', Math.max(margin - center, Math.min(0, innerWidth - center - margin)) + 'px')
    if (panel === deck) {
      if (!duration() && audio.paused) audio.preload = 'metadata'
      display()
    }
    if (keyboard) (panel === deck ? jog : chips[tone]).focus({preventScroll:true})
  }
  for (const button of [theme, music]) {
    bindTrigger(button, keyboard => reveal(button, keyboard), () => close(true))
    button.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const step = ['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 0
      if (button === theme && step) choose(tone + step)
      else if (button === music && e.key.toLowerCase() === 'm') { if (!e.repeat) mute() }
      else if (button === music && (step || e.key === 'Home' || e.key === 'End')) {
        if (!fixed) volume(step ? percent + 5 * step : e.key === 'Home' ? 0 : 100)
      } else return
      e.preventDefault()
    })
  }
  function outside(e: Event) {
    if (active && !active.parentElement?.contains(e.target as Node)) close()
  }
  document.addEventListener('pointerdown', outside)
  document.addEventListener('focusin', outside)
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(true) })
  window.addEventListener('blur', () => close())
  window.addEventListener('resize', () => close())
  window.addEventListener('scroll', () => close(), { passive:true })
  registerPageInit(() => {
    close()
    en = location.pathname.includes('/en/')
    chips.forEach(b => b.setAttribute('aria-label', (en ? b.dataset.en : b.dataset.zh)!))
    palette.setAttribute('aria-label', text('配色', 'Palette'))
    system.setAttribute('aria-label', text('跟随系统','Follow system'))
    deck.setAttribute('aria-label', text('磁带机','Tape deck'))
    slider.setAttribute('aria-label', text('音量','Volume'))
    muteButton.setAttribute('aria-label', text('静音','Mute'))
    jog.setAttribute('aria-label', text('左右拨动调整进度','Drag to seek'))
    switches.forEach(b => b.setAttribute('aria-label', Number(b.dataset.stepTrack) > 0
      ? text('下一首','Next track') : text('上一首','Previous track')))
    byId('theme-help').textContent = text('长按或按 Shift + Enter 换配色。','Hold or press Shift + Enter for colors.')
    byId('music-help').textContent = text('长按或按 Shift + Enter 换曲和定位。方向键调音量，M 静音。','Hold or press Shift + Enter for tracks and seeking. Arrows for volume, M to mute.')
    announce()
    paint(tone)
    volume(percent, false)
  })
}
