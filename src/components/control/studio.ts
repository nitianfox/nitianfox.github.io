import { registerPageInit } from '@utils/pageInit'

/** 指针离开拨盘也继续跟踪。纵向操作交还页面，取消操作还原按下时的值。 */
function dial(button: HTMLElement, value: () => number, preview: (start: number, dx: number) => void,
              commit: () => void, hold: () => void, hint: () => void, hide: () => void) {
  let pointer: number | undefined
  let x = 0, y = 0, start = 0, timer = 0
  let blocked = false, dragging = false, held = false
  button.onpointerdown = event => {
    if (pointer !== undefined || !event.isPrimary || event.button !== 0) return
    pointer = event.pointerId
    button.setPointerCapture(pointer)
    x = event.clientX
    y = event.clientY
    start = value()
    blocked = dragging = held = false
    timer = window.setTimeout(() => {
      held = blocked = true
      hint()
    }, 550)
  }
  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return
    const dx = event.clientX - x, dy = event.clientY - y
    if (held && Math.max(Math.abs(dx), Math.abs(dy)) >= 8) {
      held = false
      hide()
    }
    if (blocked && !dragging) return
    if (!dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return
      clearTimeout(timer)
      blocked = true
      if (Math.abs(dx) < Math.abs(dy) * 1.4) return
      dragging = true
    }
    preview(start, dx)
  }
  button.onpointermove = move
  const end = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return
    if (event.type === 'pointerup') move(event)
    clearTimeout(timer)
    pointer = undefined
    if (event.type !== 'pointerup') {
      blocked = true
      if (dragging) preview(start, 0)
      hide()
    } else if (dragging) commit()
    else if (held) hold()
    else if (!blocked && event.pointerType === 'touch') {
      // 横拖后立即轻点时 Chromium 偶尔省略 click。在用户松手时执行一次。
      blocked = true
      button.click()
    }
  }
  button.onpointerup = button.onpointercancel = button.onlostpointercapture = end
  // 松开后浏览器可能合成 click，键盘与辅助技术产生的 click 仍要响应。
  button.addEventListener('click', e => {
    if (blocked && e.detail) {
      e.stopImmediatePropagation()
      e.preventDefault()
    }
  }, true)
  button.oncontextmenu = e => e.preventDefault()
}

/** 顶栏位于 swup 容器外。只给 MusicPlayer 已有的音频对象绑定一次。 */
export function connectStudio(audio: HTMLAudioElement, music: HTMLElement) {
  const root = document.documentElement
  const theme = document.getElementById('themeToggle')!
  const status = document.getElementById('studio-status')!
  const preference = matchMedia('(prefers-color-scheme: dark)')
  const modes = ['system', 'light', 'dark']
  const tones = ['paper', 'pine', 'tide', 'iris']
  const read = (key: string) => {
    try { return localStorage.getItem(key) || '' } catch { return '' }
  }
  const save = (key: string, value: string) => {
    try { localStorage.setItem(key, value) } catch { /* 仅本次有效 */ }
  }
  let en = false, timer = 0
  let mode = Math.max(0, modes.indexOf(read('theme')))
  let tone = Math.max(0, tones.indexOf(root.dataset.tone || 'paper'))
  const hide = () => status.classList.remove('show')
  function show(text: string) {
    clearTimeout(timer)
    status.textContent = text
    status.classList.add('show')
    timer = window.setTimeout(hide, 1900)
  }
  const modeName = () => (en ? ['System', 'Light', 'Dark'] : ['跟随系统', '浅色', '深色'])[mode]
  const toneIndex = () => ((tone % tones.length) + tones.length) % tones.length
  const toneName = () => (en ? ['Paper', 'Pine', 'Tide', 'Dusk'] : ['暖纸', '松林', '海盐', '暮紫'])
    [toneIndex()]
  function appearance() {
    const dark = mode === 2 || (mode === 0 && preference.matches)
    root.classList.toggle('system-theme', mode === 0)
    root.classList.toggle('dark', dark)
    if (dark) root.dataset.theme = 'dark'
    else delete root.dataset.theme
    theme.dataset.mode = modes[mode]
    theme.style.setProperty('--turn', -90 * tone + 'deg')
    theme.setAttribute('aria-label', (en ? 'Switch appearance, ' : '切换明暗模式，') + modeName() + ' · ' + toneName())
  }
  function paint(next: number) {
    tone = next
    root.dataset.tone = tones[toneIndex()]
    appearance()
    show(toneName() + ' · ' + modeName())
  }
  const rememberTone = () => save('ntfox-tone', root.dataset.tone!)
  function stepTone(step: number) {
    paint(tone + step)
    rememberTone()
  }
  theme.onclick = () => {
    mode = (mode + 1) % modes.length
    save('theme', modes[mode])
    appearance()
    show(modeName() + (en ? ' · Drag to change palette' : ' · 左右拖动换配色'))
  }
  preference.addEventListener('change', appearance)
  dial(theme, () => tone, (start, dx) => paint(start + Math.round(dx / 28)),
    rememberTone, () => stepTone(1), () => show(en ? 'Release for next palette' : '松开换配色'), hide)

  // 部分移动浏览器的媒体音量只读。保留静音开关，改用设备按键提示。
  try { audio.volume = .25 } catch {}
  const fixed = audio.volume !== .25
  const saved = read('ntfox-volume')
  let percent = /^([0-9]{1,2}|100)$/.test(saved) ? Number(saved) : 25
  let previous = Number(read('ntfox-before-mute'))
  if (!Number.isInteger(previous) || previous < 1 || previous > 100) previous = 25
  if (percent) previous = percent
  function level() {
    if (audio.muted) return en ? 'Muted' : '静音'
    if (fixed) return en ? 'Use device volume keys' : '请用设备音量键调节'
    return (en ? 'Volume ' : '音量 ') + percent + '%'
  }
  function volume(next: number) {
    percent = Math.min(100, Math.max(0, next))
    if (!fixed) audio.volume = percent / 100
    audio.muted = percent === 0
    music.toggleAttribute('data-muted', audio.muted)
    music.style.setProperty('--level', (fixed && percent ? 100 : percent) + '%')
    music.setAttribute('aria-label', (en ? 'Background music, ' : '背景音乐，') + level())
  }
  function rememberVolume() {
    if (percent) previous = percent
    save('ntfox-volume', String(percent))
    save('ntfox-before-mute', String(previous))
    show(level())
  }
  function mute() {
    volume(audio.muted ? previous : 0)
    rememberVolume()
  }
  dial(music, () => percent, (start, dx) => {
    if (!fixed) volume(start + Math.round(dx))
    show(level())
  }, rememberVolume, mute, () => show(audio.muted
    ? (en ? 'Release to unmute' : '松开恢复声音') : (en ? 'Release to mute' : '松开静音')), hide)
  music.addEventListener('click', () => show(level() + (fixed ? '' : (en ? ' · Drag to adjust' : ' · 左右拖动调节'))))

  function sync() {
    hide()
    en = location.pathname.includes('/en/')
    appearance()
    volume(percent)
    document.getElementById('theme-help')!.textContent = en
      ? 'Tap for light or dark. Drag, hold or use arrows to change palette.'
      : '轻点切换明暗，左右拖动、长按或用方向键换配色。'
    document.getElementById('music-help')!.textContent = en
      ? 'Tap to play or pause. Drag or use arrows for volume. Hold or press M to mute or restore.'
      : '轻点播放或暂停，左右拖动或用方向键调音量，长按或按 M 静音或恢复。'
  }
  for (const button of [theme, music]) {
    const help = () => show(document.getElementById(button.getAttribute('aria-describedby')!)!.textContent!)
    let hoverTimer = 0
    button.onpointerenter = e => {
      if (e.pointerType === 'mouse' && !e.buttons) hoverTimer = window.setTimeout(help, 350)
    }
    button.onpointerleave = () => clearTimeout(hoverTimer)
    button.addEventListener('pointerdown', () => clearTimeout(hoverTimer))
    button.onfocus = () => { if (button.matches(':focus-visible')) help() }
    button.onblur = hide
    button.onkeydown = e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const step = ['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(e.key) ? -1 : 0
      if (e.key === 'Escape') { clearTimeout(hoverTimer); hide() }
      else if (button === theme && step) stepTone(step)
      else if (button === music && e.key.toLowerCase() === 'm') { if (!e.repeat) mute() }
      else if (button === music && (step || e.key === 'Home' || e.key === 'End')) {
        if (!fixed) volume(step ? percent + 5 * step : e.key === 'Home' ? 0 : 100)
        rememberVolume()
      } else return
      e.preventDefault()
    }
  }
  document.addEventListener('pointerdown', e => {
    if (!(e.target instanceof Element && e.target.closest('#studio'))) hide()
  })
  registerPageInit(sync)
}
