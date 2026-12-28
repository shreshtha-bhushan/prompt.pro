"""Run from repository root with Python Playwright, chromium, tsx and web dependencies installed."""
import os, json, shutil, subprocess, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

baseline = Path('scripts/layout-baseline.json')
assert Path('shared/foundations.css').read_bytes() == Path('web/src/styles/foundations.css').read_bytes()
markup=subprocess.check_output(['node','-r','tsx/cjs','-e',"""
global.React=require("react");
console.log(require("react-dom/server").renderToStaticMarkup(
  React.createElement(require("./src/components/skeletons/AnalyticsSkeleton").AnalyticsSkeleton)))
"""],cwd='web', text=True)
results={}
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    css=Path(tmp)/'dashboard.css'
    subprocess.run(['node_modules/.bin/tailwindcss','-i','src/app/globals.css','-o',str(css)],cwd='web',check=True)
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM') or shutil.which('chromium'))
    page=browser.new_page(reduced_motion='reduce')
    page.route('**/*',lambda r:r.abort() if r.request.url.startswith('http') or r.request.resource_type=='script' else r.continue_())
    for width in [375,768,1024,1280,1440,400]:
        page.set_viewport_size({'width':width,'height':900})
        if width==400:
            page.goto(Path('popup/popup.html').resolve().as_uri())
            selector='.popup__header, .popup__avatar-btn'
        else:
            page.set_content('<!doctype html><style>'+css.read_text()+'</style><main class="px-8 pt-6">'+markup+'</main>')
            selector='main > div > .grid:first-of-type > div, main > div > div:nth-child(2) > div'
        page.add_style_tag(content='*{animation:none!important;transition:none!important}')
        boxes=page.locator(selector).evaluate_all("""els=>els.map(e=>{
          const {x,y,width,height}=e.getBoundingClientRect(), style=getComputedStyle(e);
          return [x,y,width,height,style.borderRadius,style.backgroundColor]})""")
        assert boxes and all(b[2]>0 and b[3]>0 for b in boxes), boxes
        assert page.evaluate('document.documentElement.scrollWidth')<=width,width
        results[str(width)]=boxes
    browser.close()
if '--record' in sys.argv:
    baseline.write_text(json.dumps(results,indent=2)+'\n')
else:
    assert results==json.loads(baseline.read_text()),results
