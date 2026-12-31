"""Check links in an isolated headless Chromium session. Pass one or more preview roots."""
import shutil
import sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright


def journey(browser, base, width):
    phone = width < 768
    lang = "" if phone else "/en"
    p = browser.new_page(viewport={"width": width, "height": 860}, is_mobile=phone,
                         has_touch=phone, reduced_motion="reduce" if phone else "no-preference")
    p.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=urlsplit(base)._replace(path='').geturl())
    p.set_default_timeout(24000)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(base).netloc else r.abort())

    def use(target):
        target.tap() if phone else target.press("Enter")

    def copied(button, expected):
        use(button)
        p.wait_for_function("href => navigator.clipboard.readText().then(t => t === href)", arg=expected)
        assert button.locator("span").inner_text() == ("已复制链接" if phone else "Link copied")
        return p.evaluate("navigator.clipboard.readText()")

    photo = base + lang + "/blog/photo-260302/"
    p.goto(photo + "?source=discard#print-05")
    use(p.locator("#print-05 + img[data-lb-bound]"))
    link = p.locator("#momo-lightbox [data-frame-link]")
    link.wait_for()
    assert p.locator(".lightbox-bar").evaluate("e=>e.scrollWidth<=innerWidth")
    copied(link, photo + "#print-05")
    p.keyboard.press("ArrowRight")
    p.wait_for_function("document.querySelector('#lb-counter').innerText.startsWith('6 /')")
    assert not link.locator("span").inner_text()
    href = copied(link, photo + "#print-06")
    p.goto(href)
    p.wait_for_function("Math.abs(document.querySelector('#print-06').parentElement.getBoundingClientRect().top-96)<26")
    print("PASS", base, width, "photo 05 -> 06, clean URL, copied link reopened")

    p.goto(base + lang + "/works/")
    plate = p.locator('[data-plate="01-09"]')
    use(plate.locator('[data-file="02"]'))
    plate.locator('[data-file="02"][aria-pressed=true]').wait_for()
    work = base + lang + "/blog/works/01-09/"
    href = copied(plate.locator("[data-frame-link]"), work + "?view=02")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
    p.goto(href)
    p.wait_for_selector('.angles [data-file="02"][aria-pressed=true]')
    use(p.locator("[data-angles] .view[role=button]"))
    copied(link, work + "?view=02")
    p.keyboard.press("ArrowLeft")
    p.wait_for_function("document.querySelector('#lb-counter').innerText.startsWith('2 /')")
    copied(link, work + "?view=01")
    p.keyboard.press("ArrowLeft")
    p.wait_for_function("document.querySelector('#lb-counter').innerText.startsWith('1 /')")
    copied(link, work)
    print("PASS", base, width, "plate, detail 02 -> 01 -> cover")
    prompts = []
    def manual(dialog):
        prompts.append(dialog.default_value)
        dialog.dismiss()
    p.on("dialog", manual)
    p.evaluate("Object.defineProperty(navigator,'clipboard',{value:undefined})")
    use(link)
    assert prompts == [work] and not errors, (prompts, errors)
    p.keyboard.press("Escape")
    p.locator("#momo-lightbox").wait_for(state="hidden")
    use(p.locator(".markdown-content img[data-lb-bound]").first)
    p.wait_for_selector("#momo-lightbox:modal")
    assert link.is_hidden()
    for _ in range(8):
        p.keyboard.press("Tab")
        assert p.evaluate("!document.activeElement.hidden && !!document.activeElement.closest('dialog')")
    assert not errors, errors
    print("PASS", base, width, "fallback, unsupported image and tab order")
    p.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        for url in sys.argv[1:] or ["http://127.0.0.1:4321"]:
            for width in [280, 1360]:
                journey(browser, url.rstrip("/"), width)
        browser.close()
