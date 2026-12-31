"""Chromium regression for the journal diptychs and native motion studies."""
from pathlib import Path
import runpy
import shutil
import sys
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import sync_playwright

contrast = runpy.run_path(str(Path(__file__).with_name('check-experience.py')))['CONTRAST']


def visit(browser, base, width, lang, reduce):
    phone = width < 768
    page = browser.new_page(viewport=dict(width=width, height=844), is_mobile=phone,
                            has_touch=phone, reduced_motion='reduce' if reduce else 'no-preference')
    page.set_default_timeout(28000)
    errors, media = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('response', lambda r: errors.append([r.url, r.status]) if r.status >= 400 else None)
    page.on('request', lambda r: media.append(r.url) if '/gifs/' in r.url or r.url.endswith('.mp4') else None)
    page.route('**/*', lambda r: r.continue_() if urlsplit(r.request.url).netloc == urlsplit(base).netloc
               and '/music/' not in r.request.url else r.abort())
    root = base + '/' + lang
    page.goto(root)
    page.wait_for_selector('[data-frame]:enabled')
    page.evaluate('document.fonts.ready')
    frames = page.locator('.spread').evaluate('s=>JSON.parse(s.dataset.scenes)')
    assert len(frames) == 4

    def activate(el):
        el.tap() if phone else el.press('Enter')

    def selected(i):
        f = frames[i]
        page.wait_for_selector(f'[data-frame="{i}"][aria-pressed=true]')
        assert page.locator('.spread .picture img:last-of-type').get_attribute('src') == f['image']
        assert page.locator('.spread .object img:last-of-type').get_attribute('src') == f['design']
        assert page.locator('.match').get_attribute('href') == f['to']
        assert page.locator('.series').get_attribute('href') == f['href']
        assert page.locator('.spread h1 a').text_content() == f['title']
        assert page.locator('.work-id span').text_content() == f['id']
        assert page.locator('.seal svg:visible').count() == 1
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        if phone:
            assert page.evaluate("""() => {
              const r = s=>document.querySelector(s).getBoundingClientRect()
              return r('.object').right <= r('.link-caption').left &&
                r('.match strong').bottom <= r('.pair-link button').top
            }""")
        if reduce:
            assert page.locator('.picture img, .pair-link img').count() == 2

    choices = page.locator('[data-frame]')
    selected(0)
    if phone:
        activate(choices.nth(1))
    else:
        choices.first.press('ArrowRight')
    selected(1)
    activate(page.locator('[data-compare]'))
    page.wait_for_selector('#light-room:modal .print-pair img')
    assert page.locator('#light-room [data-design]').get_attribute('href') == frames[1]['to']
    page.keyboard.press('Escape')
    page.wait_for_selector('[data-compare]:focus')
    choices.nth(1).press('End')
    selected(3)
    choices.nth(3).press('Home')
    selected(0)
    print('PASS', base, width, 'pairs, comparison, focus, Home/End, reduced motion' if reduce
          else 'pairs, comparison, focus, Home/End, normal motion')

    # A failed second image must leave the earlier pair and both destinations intact.
    blocked = urljoin(root, frames[2]['design'])
    page.route(blocked, lambda r: r.abort())
    activate(choices.nth(2))
    page.wait_for_selector('[data-scenes] [data-load-error]:not(:empty)')
    selected(0)
    page.unroute(blocked)
    choices.evaluate_all('b=>{b[1].click(); b[3].click(); b[2].click()}')
    selected(2)
    page.wait_for_function("""() => document.querySelectorAll('.picture img, .pair-link img').length === 2""")
    selected(2)
    assert not page.locator('[data-scenes] [data-load-error]').text_content()
    print('PASS', width, 'image failure, retry, rapid choices and matching links')

    if width == 390:
        minimum = 21
        for mode in ('dark', 'light'):
            page.press('#themeToggle', 'Enter')
            for i, tone in enumerate(('paper', 'pine', 'tide', 'iris')):
                assert page.evaluate("""([mode,tone])=>document.documentElement.dataset.tone===tone &&
                    (document.documentElement.dataset.theme||'light')===mode""", [mode,tone])
                for j in range(4):
                    choices.nth(j).evaluate('e=>e.click()')
                    selected(j)
                    ratios = page.evaluate(contrast, ['.stamp', '.stamp time', '.series', '.pair-link button',
                                                      '.match strong', '.spread p', '.recent span'])
                    minimum = min(minimum, *ratios)
                page.press('#themeToggle', 'ArrowRight')
        assert minimum >= 4.5, minimum
        print('PASS', width, '32 scene/palette combinations, minimum text contrast', round(minimum, 2))

    # Follow the actual home link when present. The most recent three entries change over time.
    for article, count in [('practice-roofrack', 4), ('practice-suitcase', 1)]:
        if count == 1:
            page.goto(root)
        link = page.locator(f'.recent a[href$="/{article}/"]')
        media.clear()
        if link.count():
            activate(link)
        else:
            page.goto(root + 'blog/' + article + '/')
        page.wait_for_selector('html:not(.is-changing) .shot-reel[data-ready]')
        reel = page.locator('.shot-reel')
        assert reel.locator('video').count() == count
        assert reel.locator('video:visible').count() == 1
        video = reel.locator('video:visible')
        video.scroll_into_view_if_needed()
        assert video.evaluate("v=>!v.controls && !v.autoplay && v.paused && v.playsInline && v.preload==='none'")
        assert not media, media
        if count > 1:
            buttons = reel.locator('.shot-strip button')
            assert buttons.count() == count
            if phone:
                activate(buttons.nth(1))
            else:
                buttons.first.press('ArrowRight')
            assert buttons.nth(1).get_attribute('aria-pressed') == 'true'
            assert not media, media
        target = video.get_attribute('src')
        play = reel.locator('.shot-play:visible')
        assert play.get_attribute('aria-label')
        activate(play)
        page.wait_for_function("""()=>[...document.querySelectorAll('.shot-reel video')].some(v=>!v.paused&&v.currentTime>.08)""")
        assert [urlsplit(u).path for u in media] == [urlsplit(target).path], media
        assert video.evaluate('v=>v.controls && v.muted && v.seekable.end(0)>1')
        video.evaluate('v=>{v.pause();v.currentTime=v.duration / 2}')
        page.wait_for_function("""()=>[...document.querySelectorAll('.shot-reel video')].some(v=>v.paused&&!v.seeking&&v.currentTime>1)""")
        if count > 1:
            video.evaluate('v=>v.play()')
            activate(buttons.nth(2))
            assert reel.locator('video').evaluate_all('vs=>vs.every(v=>v.paused)')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        original = reel.locator('.shot-original:visible')
        expected = original.get_attribute('href')
        activate(original)
        page.wait_for_selector('#momo-lightbox:modal')
        page.wait_for_function('()=>document.querySelector("#lb-img").naturalWidth > 0')
        assert urlsplit(page.locator('#lb-img').get_attribute('src')).path == expected
        assert not page.locator('#momo-lightbox [data-frame-link]').is_visible()
        assert {urlsplit(u).path for u in media if '/gifs/' in u} == {expected}
        page.keyboard.press('Escape')
        page.wait_for_selector('.shot-original:focus')
        print('PASS', width, article, 'posters only, play, pause, seek, chosen GIF only, focus')
    assert not errors, errors
    page.close()


def fallback(browser, base):
    page = browser.new_page(java_script_enabled=False)
    page.route('**/*', lambda r:r.continue_() if r.request.url.startswith(base + '/') else r.abort())
    page.goto(base + '/blog/practice-roofrack/')
    assert page.locator('.shot-panel:visible video[controls]').count() == 4
    assert page.locator('.shot-original:visible[href$=".gif"]').count() == 4
    assert not page.locator('.shot-strip').is_visible()
    print('PASS', base, 'no-JS native controls and original GIF links')
    page.close()


if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        for origin in sys.argv[1:] or ['http://127.0.0.1:4321']:
            base = origin.rstrip('/')
            visit(browser, base, 390, '', True)
            visit(browser, base, 1360, 'en/', False)
            fallback(browser, base)
        browser.close()
