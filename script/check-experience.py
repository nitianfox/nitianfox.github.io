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
    gesture(session, *center("#bgm-button"), 38, 2)
    check(page.evaluate("""document.documentElement.dataset.tone==='paper' && !localStorage.theme &&
          testPlayer.paused && testPlayer.volume===.25 && !document.querySelector('.tray:not([hidden])')"""),
          "swiping closed controls does nothing")
    hold("#themeToggle")
    check(page.locator("#palette-dial").is_visible() and page.evaluate(
        "document.documentElement.dataset.tone==='paper' && !localStorage.theme"),
        "release leaves palette open without changing mode or color")
    page.tap('#palette-dial [data-tone=pine]')
    check(page.evaluate("localStorage['ntfox-tone']==='pine'"), "tap swatch")
    gesture(session, *center('#palette-dial [data-tone=pine]'), 51, 0)
    check(page.evaluate("localStorage['ntfox-tone']==='tide' && !localStorage.theme"),
          "slide on open dial changes color alone")
    page.tap("#themeToggle")
    check(page.locator("#palette-dial").is_hidden() and page.evaluate(
        "localStorage.theme==='dark' && localStorage['ntfox-tone']==='tide'"),
        "tap switches brightness once and preserves palette")
    hold("#bgm-button")
    page.wait_for_function("Number.isFinite(testPlayer.duration)")
    check(page.locator("#tape-deck").is_visible() and page.evaluate(
        "testPlayer.paused && !testPlayer.muted && testPlayer.currentTime===0"),
        "release leaves tape open without playing, muting or seeking")
    check(not any(label.strip() for label in page.locator(".tray button").all_text_contents()),
        "icon-only controls")
    for step, name in [(-1, 'after-rain'), (1, 'intro-another-line')]:
        page.tap(f'[data-step-track="{step}"]')
        page.wait_for_function("""name => testPlayer.currentSrc.endsWith('/'+name+'.mp3') &&
            Number.isFinite(testPlayer.duration)""", arg=name)
        check(page.evaluate("""name=>testPlayer.paused && testPlayer.volume===.25 &&
            document.querySelector('.lamps .lit').dataset.track===name""", name), "paused track " + name)
    gesture(session, *center("#jog"), 38, 0)
    page.wait_for_function("!testPlayer.seeking && Math.abs(testPlayer.currentTime-15.2)<1")
    x, y = center("#jog")
    for kind, dx in [("touchStart", 0), ("touchMove", 30), ("touchCancel", 0)]:
        session.send("Input.dispatchTouchEvent", {
            "type": kind, "touchPoints": [] if kind == "touchCancel" else [dict(x=x+dx, y=y)]
        })
    check(page.evaluate("""testPlayer.paused && testPlayer.volume===.25 &&
        Math.abs(testPlayer.currentTime-15.2)<1 && document.querySelector('#jog').ariaValueNow==='15'"""),
        "seek and cancel preserve paused state and volume")
    page.tap("#bgm-volume")
    check(page.evaluate("Math.abs(testPlayer.volume-.5)<.02 && testPlayer.paused"), "volume slider")
    page.tap("#mute-button")
    page.tap("#bgm-button")
    page.wait_for_selector("html.bgm-on")
    hold("#bgm-button")
    check(page.evaluate("""!testPlayer.paused && testPlayer.muted && testPlayer.currentTime>=14 &&
        !document.querySelector('#tape-deck').getAnimations({subtree:true}).length"""),
        "music starts at selected time and reduced motion disables animation")
    gesture(session, *center("#jog"), -25, 0)
    page.tap('[data-step-track="1"]')
    page.wait_for_function("testPlayer.currentSrc.endsWith('/paper-boat.mp3') && testPlayer.currentTime>0")
    check(page.evaluate("!testPlayer.paused && testPlayer.muted"), "tap immediately after rewind switches track and retains mute")
    page.tap("#bgm-button")
    page.wait_for_function("testPlayer.paused")
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("#bgm-button[data-muted]")
    check(page.evaluate("""testPlayer.muted && document.documentElement.dataset.tone==='tide' &&
          testPlayer.src.endsWith('/paper-boat.mp3') && testPlayer.paused"""),
          "reload restores track, mute and palette without playing")
    hold("#bgm-button")
    page.tap("#mute-button")
    check(page.evaluate("!testPlayer.muted && Math.abs(testPlayer.volume-.5)<.02 && testPlayer.paused"),
          "unmute restores previous volume")
    page.keyboard.press("Escape")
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

    check(page.locator("#bgm-volume").count() == 1 and page.locator(".tray:visible").count() == 0
          and page.evaluate("""document.querySelector('#themeToggle').getBoundingClientRect().right <
          document.querySelector('#bgm-button').getBoundingClientRect().left"""),
          "separated buttons and one hidden volume control")
    drag("#themeToggle", -29, 1)
    drag("#bgm-button", -15, 0)
    drag("#bgm-button", 4, 30)
    check(page.evaluate("""testPlayer.paused && testPlayer.volume===.25 &&
        !localStorage['ntfox-tone'] && !localStorage.theme"""), "drag on closed controls ignored")
    page.locator("#themeToggle").hover()
    page.mouse.down()
    page.wait_for_timeout(570)
    page.mouse.up()
    drag("#palette-dial [data-tone=paper]", 128, 0)
    check(page.evaluate("localStorage['ntfox-tone']==='iris' && !localStorage.theme"),
          "mouse hold, release, drag to last color")
    page.keyboard.press("Escape")
    check(page.evaluate("document.activeElement.id==='themeToggle'"), "focus returns to appearance")
    page.keyboard.press("Shift+Enter")
    page.keyboard.press("ArrowRight")
    check(page.evaluate("localStorage['ntfox-tone']==='paper' && document.activeElement.dataset.tone==='paper'"),
          "keyboard palette wraps")
    page.click("#system-mode")
    check(page.evaluate("localStorage.theme==='light'"), "lock current appearance")
    page.click("#system-mode")
    check(page.evaluate("localStorage.theme==='system'"), "restore system appearance")
    page.press("#bgm-button", "Shift+Enter")
    page.wait_for_function("Number.isFinite(testPlayer.duration)")
    check(page.locator("#palette-dial").is_hidden() and page.evaluate("document.activeElement.id==='jog'"),
          "only tape open and jog focused")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowLeft")
    page.wait_for_function("!testPlayer.seeking && Math.abs(testPlayer.currentTime-5)<.5")
    drag("#jog", -35, 0)
    page.wait_for_function("!testPlayer.seeking && testPlayer.currentTime===0")
    page.keyboard.press("Escape")
    check(page.evaluate("document.activeElement.id==='bgm-button' && testPlayer.paused"),
          "keyboard seek and mouse rewind clamp at start, Escape returns to music")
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
    for mode in ("dark", "light"):
        page.press("#themeToggle", "Enter")
        for tone in ("paper", "pine", "tide", "iris"):
            check(page.evaluate("""([mode,tone])=>document.documentElement.dataset.tone===tone &&
              (document.documentElement.dataset.theme||'light')===mode""", [mode, tone]),
                  "via keyboard " + mode + " " + tone)
            page.wait_for_timeout(100)
            ratios = page.evaluate(CONTRAST, ["aside a", ".markdown-content p", "#search-button", "#themeToggle", "#bgm-button"])
            check(min(ratios[:2]) >= 4.5 and min(ratios[2:]) >= 3,
                  f"{mode} {tone} contents/body/search/appearance/music " + str([round(v,2) for v in ratios]))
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


def light_archive(page, base):
    phone = page.viewport_size["width"] < 768
    dialog = page.locator("#light-room")
    photo = dialog.locator(".negative img")
    def activate(selector):
        target = page.locator(selector).first
        if phone:
            target.tap()
        else:
            target.press("Enter")

    load(page, base + "/")
    page.click('[data-frame="1"]')
    entry = '.enter-room[data-room="photo-230812"]'
    page.wait_for_selector(entry)
    check(not dialog.locator(".film img[src]").count(), "no archive thumbnails fetched before opening")
    activate(entry)
    photo.wait_for()
    check("photo-230812/" in photo.get_attribute("src"), "archive follows the journal selection")
    activate("#light-room [data-pair]")
    dialog.locator(".print-pair img").wait_for()
    check(dialog.locator("[data-design]").get_attribute("href").endswith("/blog/works/02-15/"),
          "pond is paired with the tea hills")
    if phone:
        gesture(page.context.new_cdp_session(page), 260, 210, -132, 4)
    else:
        page.keyboard.press("ArrowRight")
    dialog.locator('.negative img[src$="photo-230812/02.jpg"]').wait_for()
    if phone:
        photo.tap()
    else:
        activate("#light-room [data-full]")
    check(dialog.locator(".film").is_hidden() and dialog.locator(".legend").is_hidden(),
          "full view keeps the photo and hides the strip")
    activate("#light-room [data-full]")
    page.keyboard.press("Escape")
    dialog.wait_for(state="hidden")
    check(page.locator(entry).evaluate("el=>el===document.activeElement"), "archive restores journal focus")

    load(page, base + "/en/photos/")
    target = 'button[data-room$="photo-260302/05.jpg"]'
    page.locator(target).evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
    start = page.evaluate("scrollY")
    activate(target)
    photo.wait_for()
    check(dialog.get_attribute("aria-label") == "Light archive" and
          photo.get_attribute("src").endswith("photo-260302/05.jpg") and
          dialog.locator("[data-article]").get_attribute("href").endswith("/en/blog/photo-260302/#print-05"),
          "English photo opens at the correct frame")
    for key in ("Tab", "Shift+Tab"):
        page.keyboard.press(key)
        check(dialog.evaluate("el=>el.contains(document.activeElement)"), key + " stays in archive")
    page.keyboard.press("End")
    dialog.locator('.film button:last-child[aria-current=true]').wait_for()
    page.keyboard.press("ArrowRight")
    dialog.locator('.film button:first-child[aria-current=true]').wait_for()
    old = photo.get_attribute("src")
    activate("#light-room [data-random]")
    page.wait_for_function("url=>document.querySelector('#light-room .negative img').getAttribute('src')!==url", arg=old)
    check(dialog.locator("[aria-current=true]").count() == 1, "shuffle advances with one selected frame")
    page.keyboard.press("Escape")
    dialog.wait_for(state="hidden")
    check(page.locator(target).evaluate("el=>el===document.activeElement") and abs(page.evaluate("scrollY")-start)<2,
          "archive restores focus and scroll in the long photo list")

    load(page, base + "/works/")
    activate('.proofs [data-room="photo-260901"]')
    dialog.locator(".paired .print-pair img").wait_for()
    activate("#light-room [data-design]")
    page.wait_for_url(base + "/blog/works/02-19/")
    page.wait_for_selector("html:not(.is-changing) .markdown-content")
    check(page.evaluate("document.documentElement.style.overflow!=='hidden'"), "paired work opens with scrolling enabled")


def plates(page, base):
    phone = page.viewport_size["width"] < 768

    def activate(item):
        item.scroll_into_view_if_needed()
        item.tap() if phone else item.press("Enter")

    prefix = "" if phone else "/en"
    load(page, base + prefix + "/works/")
    page.wait_for_selector("[data-plate] [data-crop]:visible")
    items = page.locator("[data-plate]")
    check(items.count() == 3 and page.locator(".work-card").count() == 60,
          "three plates within the original selection")
    for work, file in [("04-35", "03"), ("daily-04", "01"), ("01-09", "02")]:
        plate = page.locator(f'[data-plate="{work}"]')
        target = plate.locator(f'[data-file="{file}"]')
        activate(target)
        plate.locator(f'[data-file="{file}"][aria-pressed=true]').wait_for()
        link = plate.locator("a.view")
        expected = f"{base}{prefix}/blog/works/{work}/?view={file}"
        check(link.evaluate("el => el.href") == expected and
              link.locator("img").last.get_attribute("src") == target.get_attribute("data-src"),
              work + " carries selected image into project link")
        crop = plate.locator("[data-crop]")
        height = link.bounding_box()["height"]
        activate(crop)
        page.wait_for_function("""id=>getComputedStyle(document.querySelector(
            '[data-plate="'+id+'"] .view img:last-of-type')).transform !== 'none'""", arg=work)
        check(crop.get_attribute("aria-pressed") == "true" and link.bounding_box()["height"] == height,
              work + " magnifies without reflow")
        activate(crop)
        check(crop.get_attribute("aria-pressed") == "false", work + " full view restored")
    activate(link)
    page.wait_for_url(expected)
    page.wait_for_selector('html:not(.is-changing) .angles [data-file="02"][aria-pressed=true]')
    frame = page.locator('[data-angles] .view[aria-haspopup=dialog]')
    activate(frame)
    page.wait_for_selector("#momo-lightbox:modal")
    page.wait_for_function("document.querySelector('#lb-img').naturalWidth>0")
    check(page.locator("#lb-img").get_attribute("src") ==
          page.locator('.angles [data-file="02"]').get_attribute("data-src"), "board opens at sketch 6")
    page.keyboard.press("Escape")
    page.locator("#momo-lightbox").wait_for(state="hidden")
    activate(page.locator("[data-next-work]"))
    page.wait_for_url(base + prefix + "/blog/works/pack-2024/")
    page.wait_for_selector('html:not(.is-changing) .work-heading [data-next-work][href*="/blog/works/01-03/"]')
    check(page.evaluate("document.documentElement.scrollWidth<=innerWidth"), "next project in same category")
    activate(page.locator(".work-heading nav a").first)
    page.wait_for_selector("html:not(.is-changing) #cat-平面")
    page.wait_for_function("""() => {
        const top = document.getElementById('cat-平面').parentElement.getBoundingClientRect().top
        return top >= 70 && top < 150
    }""")
    check(True, "category heading below fixed navigation")


def essays(page, base):
    phone = page.viewport_size["width"] < 768
    prefix = "" if phone else "/en"

    def follow(target):
        target.tap() if phone else target.press("Enter")

    load(page, base + prefix + "/photos/")
    selected = page.locator('button[data-room$="photo-260302/05.jpg"]')
    if phone:
        follow(selected)
        follow(page.locator('#light-room [data-article][href$="#print-05"]'))
    else:
        follow(selected.locator('..').locator('a'))
    page.wait_for_url(base + prefix + "/blog/photo-260302/#print-05")
    page.wait_for_selector('html:not(.is-changing) #print-05')
    page.wait_for_function("""() => {
        const top = document.querySelector('#print-05').parentElement.getBoundingClientRect().top
        return top >= 70 && top < 155
    }""")
    check(page.locator(".photo-print").count() == 8 and not page.locator("main .cover").count(),
          "selected print below the header, no duplicate cover")
    photo = page.locator('#print-05 + img[data-lb-bound]')
    check(photo.evaluate("e=>e.srcset.includes('480w') && getComputedStyle(e).objectFit==='contain'"),
          "uncropped responsive article image")
    follow(photo)
    page.wait_for_selector("#momo-lightbox:modal")
    page.wait_for_function("document.querySelector('#lb-img').naturalWidth>0")
    check(page.locator("#lb-img").get_attribute("src") == photo.evaluate("e=>e.src") and
          page.locator("#lb-counter").inner_text().startswith("5 / 8"), "full resolution at print five")
    page.keyboard.press("Escape")
    page.locator("#momo-lightbox").wait_for(state="hidden")
    check(photo.evaluate("e=>e===document.activeElement"), "photo focus on close")
    follow(page.locator("[data-next-series]"))
    page.wait_for_url(base + prefix + "/blog/photo-241222/")
    page.wait_for_selector('html:not(.is-changing) [data-next-series][href$="/photo-241221/"]')
    check(page.locator(".photo-print").count() == 1, "one-frame series")
    load(page, base + prefix + "/")
    follow(page.locator('.story .series'))
    page.wait_for_selector('html:not(.is-changing) .photo-essay .visual-pair[href$="/02-19/"]')
    follow(page.locator(".visual-pair"))
    page.wait_for_selector('html:not(.is-changing) .visual-pair[href$="/photo-260901/"]')
    follow(page.locator(".visual-pair"))
    page.wait_for_selector('html:not(.is-changing) .photo-essay .photo-inks span')
    check(page.locator(".photo-inks span").count() == 5 and
          page.url == base + prefix + "/blog/photo-260901/", "journal to design and back")


def stress(page, base):
    for path in ("/", "/en/works/", "/blog/works/02-17/", "/blog/photo-260302/"):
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
                light_archive(page, base)
                plates(page, base)
                essays(page, base)
            page.close()
        browser.close()
    check(not errors, "no page errors " + str(errors[:3]))


if __name__ == "__main__":
    main()
