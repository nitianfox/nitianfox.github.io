"""Optional browser checks for a production preview. Requires Playwright + Chromium."""
import argparse
import json
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


def check(condition, message):
    if not condition:
        raise AssertionError(message)
    print("PASS", message, flush=True)


def load(page, url):
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_selector("#themeToggle[data-mode]")
    page.evaluate("document.fonts.ready")


def gesture(session, x, y, dx, dy):
    for step in range(6):
        point = dict(x=x + dx * step / 5, y=y + dy * step / 5)
        session.send("Input.dispatchTouchEvent", {
            "type": "touchStart" if not step else "touchMove", "touchPoints": [point]
        })
    session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})


# Compute WCAG contrast against an opaque page, including the inherited text opacity.
# Photo backgrounds and translucent overlays still need visual verification.
CONTRAST = """selectors => {
  const root = document.documentElement
  const rgb = value => value.match(/[.0-9]+/g).slice(0,3).map(Number)
  const lum = color => color.map(c => c/255).map(c => c <= .04045
    ? c/12.92 : ((c+.055)/1.055)**2.4).reduce((sum,n,i) => sum+n*[.2126,.7152,.0722][i],0)
  const canvas = document.createElement('canvas').getContext('2d')
  function sample(color) {
    canvas.fillStyle = color
    canvas.fillRect(0,0,1,1)
    return [...canvas.getImageData(0,0,1,1).data].slice(0,3)
  }
  return selectors.map(selector => {
    const elements = [...document.querySelectorAll(selector)]
    if (!elements.length) throw Error(selector)
    return Math.min(...elements.map(el => {
      const style = getComputedStyle(el)
      const bg = rgb(getComputedStyle(root).backgroundColor)
      const fg = sample(style.color).map((c,i) => c*style.opacity+bg[i]*(1-style.opacity))
      const [a,b] = [lum(bg),lum(fg)].sort((a,b)=>a-b)
      return (b+.05)/(a+.05)
    }))
  })
}"""


def mobile(page, base):
    load(page, base + "/en/")
    page.wait_for_selector("[data-frame]:enabled")
    for width in (280, 320, 390, 768, 820):
        page.set_viewport_size({"width": width, "height": 850})
        metrics = page.evaluate("""() => {
          const rect = s => document.querySelector(s).getBoundingClientRect()
          const tick = rect('.ticks button')
          return [Math.min(tick.width,tick.height),rect('.wordmark').height,
            document.documentElement.scrollWidth-innerWidth]
        }""")
        check(metrics[0] >= 24 and metrics[1] < 30 and metrics[2] <= 0,
              f"{width}px header and photo targets {metrics}")
    page.set_viewport_size({"width": 390, "height": 850})
    page.click("#mobile-menu-button")
    page.focus("#mobile-category-toggle")
    page.keyboard.press("Tab")
    check(page.evaluate("!document.activeElement.closest('#mobile-category-list')"),
          "collapsed categories skipped")
    page.click("#mobile-category-toggle")
    page.keyboard.press("Tab")
    check(page.evaluate("!!document.activeElement.closest('#mobile-category-list')"),
          "expanded categories reachable")
    page.keyboard.press("Escape")
    page.wait_for_selector("#mobile-menu-container", state="hidden")
    check(page.evaluate("document.activeElement.id==='mobile-menu-button'"), "drawer focus restored")

    session = page.context.new_cdp_session(page)
    def center(selector):
        box = page.locator(selector).bounding_box()
        return box["x"] + box["width"]/2, box["y"] + box["height"]/2

    def hold(selector):
        x, y = center(selector)
        session.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [dict(x=x, y=y)]})
        page.wait_for_timeout(660)
        session.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_timeout(130)

    gesture(session, *center("#themeToggle"), 30, 1)
    check(page.evaluate("document.documentElement.dataset.tone==='pine' && !localStorage.theme"),
          "touch palette drag preserves appearance")
    hold("#themeToggle")
    check(page.evaluate("document.documentElement.dataset.tone==='tide' && !localStorage.theme"),
          "long press changes only palette")
    page.tap("#themeToggle")
    check(page.evaluate("localStorage.theme==='light' && localStorage['ntfox-tone']==='tide'"),
          "light tap preserves palette")
    x, y = center("#bgm-button")
    for kind, dx in [("touchStart", 0), ("touchMove", 30), ("touchCancel", 0)]:
        session.send("Input.dispatchTouchEvent", {
            "type": kind, "touchPoints": [] if kind == "touchCancel" else [dict(x=x+dx, y=y)]
        })
    check(page.evaluate("testPlayer.paused && testPlayer.volume===.25"), "cancel restores volume")
    gesture(session, *center("#bgm-button"), 38, 2)
    check(page.evaluate("testPlayer.paused && Math.abs(testPlayer.volume-.63)<.02"),
          "touch volume drag without playback")
    page.tap("#bgm-button")
    page.wait_for_selector("html.bgm-on")
    check(page.evaluate("!testPlayer.paused && !document.querySelector('#studio').getAnimations({subtree:true}).length"),
          "no spinning or pulsing with reduced motion")
    hold("#bgm-button")
    check(page.evaluate("testPlayer.muted && !testPlayer.paused"), "long press mutes without pausing")
    page.tap("#bgm-button")
    page.wait_for_function("testPlayer.paused")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#bgm-button[data-muted]")
    check(page.evaluate("testPlayer.muted && document.documentElement.dataset.tone==='tide'"),
          "reload restores mute and palette")
    hold("#bgm-button")
    check(page.evaluate("!testPlayer.muted && Math.abs(testPlayer.volume-.63)<.02 && testPlayer.paused"),
          "long press restores previous volume")
    page.wait_for_selector('[data-frame]:enabled')
    gesture(session, 270, 210, -120, 4)
    page.wait_for_selector('[data-frame="1"][aria-pressed=true]')
    gesture(session, 180, 245, 4, -105)
    page.wait_for_function("scrollY>35")
    check(page.locator('[data-frame="1"]').get_attribute("aria-pressed") == "true",
          "swipe changes frame, vertical drag scrolls only")

    load(page, base + "/blog/how-this-site-works/")
    page.locator("#backTop").evaluate("el=>el.focus()")
    check(page.evaluate("document.activeElement.id!=='backTop'"), "invisible quick actions skipped")
    page.evaluate("window.scrollTo({top:650,behavior:'instant'})")
    page.wait_for_selector("#fabMenu:not([inert])")
    page.focus("#menuTrigger")
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    check(page.evaluate("document.activeElement.id==='backTop'"), "trigger precedes actions")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    page.wait_for_selector("#tocPanel:not([inert])")
    check(page.evaluate("document.activeElement.id==='closeToc'"), "contents focus")
    for control in ("tocTrigger", "menuTrigger"):
        page.keyboard.press("Escape")
        check(page.evaluate("id=>document.activeElement.id===id", control)
              and page.locator("#"+control).get_attribute("aria-expanded") == "false",
              "Escape returns focus to " + control)
    page.keyboard.press("Enter")
    page.keyboard.press("Tab")
    page.keyboard.press("Enter")
    check(page.evaluate("scrollY===0"), "reduced motion returns immediately")


def desktop(page, base):
    load(page, base + "/")
    page.wait_for_selector(".secret:visible")
    page.wait_for_timeout(600)
    print("First view", json.dumps(page.evaluate("""() => ({
      fontBytes:performance.getEntriesByType('resource').filter(r=>r.name.includes('.woff2'))
        .reduce((sum,r)=>sum+r.encodedBodySize,0), shifts:window.layoutShifts
    })""")))
    def drag(selector, dx, dy):
        box = page.locator(selector).bounding_box()
        x, y = box["x"] + box["width"]/2, box["y"] + box["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx, y+dy, steps=7)
        page.mouse.up()

    check(page.locator('#tone-button, #bgm-volume, #studio [aria-expanded]').count() == 0,
          "no duplicate volume or palette panel")
    drag("#themeToggle", -29, 1)
    check(page.evaluate("localStorage['ntfox-tone']==='iris' && !localStorage.theme"),
          "mouse palette wraps without mode change")
    page.press("#themeToggle", "ArrowRight")
    drag("#bgm-button", -15, 0)
    check(page.evaluate("testPlayer.paused && Math.abs(testPlayer.volume-.1)<.001"),
          "short mouse drag adjusts volume only")
    drag("#bgm-button", 4, 30)
    check(page.evaluate("testPlayer.paused && Math.abs(testPlayer.volume-.1)<.001"),
          "vertical motion does not trigger playback or adjust volume")
    page.press("#bgm-button", "End")
    page.press("#bgm-button", "ArrowLeft")
    check(page.evaluate("testPlayer.volume===.95 && testPlayer.paused"), "keyboard volume")
    page.press("#bgm-button", "Home")
    page.press("#bgm-button", "ArrowUp")
    page.press("#bgm-button", "ArrowUp")
    page.press("#bgm-button", "Space")
    page.wait_for_selector("html.bgm-on")
    page.press("#bgm-button", "m")
    page.click('#nav-bar [data-i18n-path="/works/"]')
    page.wait_for_selector(".spotlight")
    page.wait_for_function("!document.documentElement.classList.contains('is-changing')")
    check(page.evaluate("window.testPlayer.muted && !window.testPlayer.paused"),
          "music and mute survive navigation")
    page.press("#bgm-button", "m")
    check(page.evaluate("Math.abs(window.testPlayer.volume-.1)<.001"), "last volume restored")
    page.click("#bgm-button")
    page.keyboard.press("Escape")
    page.click('.spot-actions>a')
    page.wait_for_selector(".markdown-content")
    page.wait_for_function("""[...document.styleSheets].some(s=>s.href?.includes('/400.')) ||
      [...document.fonts].some(f=>f.family.includes('Noto Serif SC'))""")
    check(page.evaluate("getComputedStyle(document.querySelector('.markdown-content')).fontFamily.includes('Noto Serif SC')"),
          "article font restored after in-site navigation")
    load(page, base + "/blog/how-this-site-works/")
    page.evaluate("scrollTo({top:1200,behavior:'instant'})")
    page.wait_for_selector("aside a:visible")
    page.wait_for_timeout(650)
    for mode in ("light", "dark"):
        page.press("#themeToggle", "Enter")
        for tone in ("paper", "pine", "tide", "iris"):
            check(page.evaluate("""([mode,tone])=>document.documentElement.dataset.tone===tone &&
              (document.documentElement.dataset.theme||'light')===mode""", [mode, tone]),
                  "via keyboard " + mode + " " + tone)
            page.wait_for_timeout(100)
            ratios = page.evaluate(CONTRAST, ["aside a", ".markdown-content p", "#search-button", "#studio .face", "#studio .meter"])
            check(min(ratios[:2]) >= 4.5 and min(ratios[2:]) >= 3,
                  f"{mode} {tone} contents/body/search/dial/meter " + str([round(v,2) for v in ratios]))
            page.press("#themeToggle", "ArrowRight")


def gallery(page, base):
    phone = page.viewport_size["width"] < 768
    load(page, base + "/en/blog/works/power-wallet/")
    frame = page.locator('[data-angles] .view[aria-haspopup=dialog]')
    views = page.locator('.angles button')
    dialog = page.locator("#momo-lightbox")
    views.nth(1).click()
    page.wait_for_selector('.angles button:nth-child(2)[aria-pressed=true]')
    frame.press("Enter")
    page.wait_for_selector("#momo-lightbox:modal")
    page.wait_for_function("document.querySelector('#lb-img').naturalWidth > 0")
    check(dialog.get_attribute("aria-label") == "Image viewer"
          and page.locator("#lb-img").get_attribute("src") == views.nth(1).get_attribute("data-src"),
          "opens the selected angle in the English viewer")
    for key in ("Tab", "Shift+Tab"):
        page.keyboard.press(key)
        check(page.evaluate("!!document.activeElement.closest('#momo-lightbox')"), key + " stays in dialog")
    if phone:
        session = page.context.new_cdp_session(page)
        gesture(session, 272, 400, -146, 3)
        check(page.evaluate("""() => document.querySelector('.lightbox-next').getBoundingClientRect().top >=
              document.querySelector('#lb-stage').getBoundingClientRect().bottom"""),
              "portrait controls outside image")
    else:
        page.keyboard.press("ArrowRight")
    page.wait_for_function("document.querySelector('#lb-counter').textContent.startsWith('3 /')")
    page.keyboard.press("=")
    check(int(page.locator("#lb-zoom").inner_text().rstrip("%")) > 100, "zoomed")
    if phone:
        gesture(session, 244, 400, -115, 0)
        check(page.locator("#lb-counter").inner_text().startswith("3 /"), "zoom drag does not turn page")
    page.keyboard.press("0")
    page.keyboard.press("Escape")
    dialog.wait_for(state="hidden")
    page.wait_for_selector('.angles button:nth-child(3)[aria-pressed=true]')
    check(frame.evaluate("el=>el===document.activeElement"), "angle and focus restored")
    inline = page.locator(".markdown-content img[data-lb-bound]").first
    inline.scroll_into_view_if_needed()
    inline.focus()
    start = page.evaluate("scrollY")
    page.keyboard.press("Space")
    dialog.wait_for()
    check(page.locator("#lb-counter").inner_text().startswith("1 /"), "article gallery is separate")
    page.keyboard.press("Escape")
    dialog.wait_for(state="hidden")
    check(inline.evaluate("el=>el===document.activeElement") and abs(page.evaluate("scrollY")-start) < 2,
          "article focus and reading position restored")
    load(page, base + "/blog/photo-230715/")
    photo = page.locator(".markdown-content img[data-lb-bound]").first
    if phone:
        photo.tap()
    else:
        photo.click()
    dialog.wait_for()
    page.wait_for_function("document.querySelector('#lb-img').naturalWidth > 0")
    check(dialog.get_attribute("aria-label") == "图片查看器", "photography viewer in Chinese")
    page.locator(".lightbox-close").click()
    dialog.wait_for(state="hidden")


def stress(page, base):
    for path in ("/", "/en/works/", "/blog/works/02-17/"):
        load(page, base + path)
        results = page.evaluate("""() => {
          const list = [...document.querySelectorAll('main h1,.work-card h3,.work-card h4,.recent strong,.post-card .title span')]
          for(const el of list) el.textContent='NTFOX'+ 'A'.repeat(60)
          return [document.documentElement.scrollWidth-innerWidth,
            list.filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+1).length]
        }""")
        check(results == [0,0], f"long titles {path} {results}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("base", nargs="?", default="http://127.0.0.1:4321")
    base = parser.parse_args().base.rstrip("/")
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        for fn, width in [(mobile,390),(desktop,1360),(stress,280)]:
            phone = width < 768
            page = browser.new_page(viewport=dict(width=width,height=850),
                                    is_mobile=phone,has_touch=phone,reduced_motion="reduce")
            page.set_default_timeout(45000)
            page.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc ==
                       urlsplit(base).netloc else r.abort())
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.add_init_script("""window.Audio=class extends window.Audio {
              constructor(...args){super(...args);window.testPlayer=this}
            }
            window.layoutShifts=[]
            new PerformanceObserver(l=>l.getEntries().filter(e=>!e.hadRecentInput)
              .forEach(e=>window.layoutShifts.push(e.value))).observe({type:'layout-shift',buffered:true})""")
            fn(page, base)
            if fn in (desktop, mobile):
                gallery(page, base)
            page.close()
        browser.close()
    check(not errors, "no page errors " + str(errors[:3]))


if __name__ == "__main__":
    main()
