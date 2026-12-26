/** 顶栏位于 swup 容器外。只给 MusicPlayer 已有的音频对象绑定一次。 */
export function connectStudio(audio: HTMLAudioElement, music: HTMLElement) {
  const root = document.documentElement
  const panel = document.getElementById('studio')!
  const toggle = document.getElementById('tone-button')!
  const tones = panel.querySelectorAll<HTMLButtonElement>('[data-tone]')
  const slider = panel.querySelector<HTMLInputElement>('#bgm-volume')!
  const output = panel.querySelector('output')!
  const mute = document.getElementById('mute-button')!
  let timer = 0
  let previous = 25
  const save = (key: string, value: string) => {
    try { localStorage.setItem('ntfox-' + key, value) } catch { /* 仅本次有效 */ }
  }
  const paint = () => {
    tones.forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.tone === (root.dataset.tone || 'paper')))
    })
  }
  paint()
  tones.forEach(button => {
    button.onclick = () => {
      const tone = button.dataset.tone!
      root.dataset.tone = tone
      save('tone', tone)
      paint()
    }
  })

  // 部分移动浏览器的媒体音量只读。保留静音开关，改用设备按键提示。
  try { audio.volume = .25 } catch {}
  const fixed = audio.volume !== .25
  if (fixed) {
    slider.hidden = output.hidden = panel.querySelector('label')!.hidden = true
    panel.querySelector<HTMLElement>('.device')!.hidden = false
  }
  function volume(percent: number) {
    if (percent > 0) previous = percent
    if (!fixed) audio.volume = percent / 100
    audio.muted = percent === 0
    mute.setAttribute('aria-pressed', String(audio.muted))
    slider.value = String(percent)
    slider.setAttribute('aria-valuetext', percent + '%')
    output.value = percent + '%'
  }
  let initial = 25
  try {
    const saved = localStorage.getItem('ntfox-volume')
    if (saved && /^([0-9]{1,2}|100)$/.test(saved)) initial = Number(saved)
    const last = Number(localStorage.getItem('ntfox-before-mute'))
    if (Number.isInteger(last) && last > 0 && last <= 100) previous = last
  } catch {}
  volume(initial)
  function remember() {
    save('volume', slider.value)
    save('before-mute', String(previous))
  }
  slider.oninput = () => volume(slider.valueAsNumber)
  slider.onchange = remember
  mute.onclick = () => {
    volume(audio.muted ? previous : 0)
    remember()
  }

  function close() {
    clearTimeout(timer)
    panel.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
  }
  function show(compact: boolean) {
    clearTimeout(timer)
    panel.toggleAttribute('data-compact', compact)
    panel.hidden = false
    toggle.setAttribute('aria-expanded', String(!compact))
    if (compact) timer = window.setTimeout(close, 4500)
  }
  toggle.onclick = () => {
    if (panel.hidden || panel.hasAttribute('data-compact')) show(false)
    else close()
  }
  music.addEventListener('click', () => show(true))
  panel.onpointerdown = () => clearTimeout(timer)
  panel.addEventListener('focusin', () => clearTimeout(timer))
  const dismiss = () => {
    const back = panel.hasAttribute('data-compact') ? music : toggle
    close()
    back.focus({ preventScroll: true })
  }
  document.getElementById('studio-close')!.onclick = dismiss
  function outside(event: Event) {
    if (panel.hidden || !(event.target instanceof Node)) return
    if (![music, toggle, panel].some(el => el.contains(event.target as Node))) close()
  }
  document.addEventListener('pointerdown', outside)
  document.addEventListener('focusin', outside)
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !panel.hidden) dismiss()
  })
  const sync = () => {
    close()
    music.setAttribute('aria-label', location.pathname.includes('/en/') ? 'Background music' : '背景音乐')
  }
  sync()
  document.addEventListener('astro:page-load', sync)
}
