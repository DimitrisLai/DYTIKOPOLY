"""Έλεγχοι χωρίς σύνδεση με Python, Playwright και προσωρινό προφίλ."""
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse
import subprocess
import json
from shutil import copytree
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
url = (root / "index.html").as_uri()
parser = argparse.ArgumentParser()
parser.add_argument("--chromium", help="Διαδρομή του εκτελέσιμου Chrome ή Chromium")
args = parser.parse_args()
errors = []
alerts = []
accept = True


def dialog(d):
    if d.type != "confirm":
        alerts.append(d.message)
    if d.type == "confirm" and not accept:
        d.dismiss()
    else:
        d.accept()


def observe(page):
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.on("dialog", dialog)
    page.on("request", lambda r: errors.append(r.url) if r.url.startswith(("http:", "https:")) else None)
    page.set_default_timeout(10000)


def upload(file):
    page.set_input_files("#file", file)
    page.wait_for_function('document.getElementById("file").value === ""')


def load(name):
    upload(root / "Tests" / name)


def save(page):
    with page.expect_download() as dl:
        page.click("#save")
    target = Path(temp) / "export.json"
    dl.value.save_as(target)
    assert json.loads(target.read_text(encoding="utf-8")) == page.evaluate("game.s")
    return target


def dbl(selector):
    box = page.locator(selector).first.bounding_box()
    page.mouse.dblclick(box["x"] + box["width"]/2, box["y"] + box["height"]/2, delay=70)


def session():
    ctx = pw.chromium.launch_persistent_context(str(Path(temp)/"profile"), executable_path=args.chromium,
        headless=True, offline=True, accept_downloads=True, viewport={"width":1366,"height":768})
    page = ctx.pages[0]
    observe(page)
    page.goto(url)
    return ctx, page


with TemporaryDirectory() as temp, sync_playwright() as pw:
    ctx, page = session()
    js = page.evaluate
    assert "0.99" in page.title()
    page.click("#photoInfo")
    assert page.get_by_role("dialog").is_visible()
    assert page.locator(".missing li").count()==4
    for name in ["Arena","Καραμπόλα","Συχνότητες","Αμπελόκηποι","1990","1999"]:
        assert name in page.inner_text("#modalcontent")
    for template in ("fotografia","provlima"):
        link=page.locator(f'#modalcontent a[href$="{template}.yml"]')
        assert link.get_attribute("href")=="https://github.com/DimitrisLai/DYTIKOPOLY/issues/new?template="+template+".yml"
        assert link.get_attribute("target")=="_blank"
    page.keyboard.press("Escape")
    page.wait_for_function("document.activeElement.id==='photoInfo'")
    page.click("#start")
    saved=js("game.s")
    page.click("#feedback")
    page.keyboard.press("Escape")
    page.wait_for_function("document.activeElement.id==='feedback'")
    page.evaluate("window.scrollTo(0,0)")
    assert js("game.s")==saved
    if js("document.fullscreenEnabled"):
        page.click("#screen")
        page.wait_for_function("document.fullscreenElement===document.documentElement")
        assert page.inner_text("#screen")=="Σε παράθυρο"
        page.click("#screen")
        page.wait_for_function("!document.fullscreenElement")
        assert js("game.s")==saved
        print("0.99 · Πλήρης οθόνη και επιστροφή με αμετάβλητη παρτίδα")
    else:
        assert page.is_hidden("#screen")
        print("0.99 · Δεν υποστηρίζεται πλήρης οθόνη στο περιβάλλον της δοκιμής")
    print("0.99 · Τέσσερις θέσεις, χρονολογίες και σύνδεσμοι συμμετοχής")
    assert js("game.s.players.length===2 && document.querySelectorAll('#tiles button').length===40")
    js("() => {game.dice=()=>[1,2]}")
    dbl("#actions button")
    assert js("game.s.phase==='buy' && game.p.cash===15000 && game.s.owners[4]===undefined")
    page.wait_for_timeout(500)
    dbl("#actions button")
    assert js("game.s.phase==='end' && game.s.turn===0 && game.p.cash===14400")
    page.wait_for_timeout(500)
    dbl("#actions button")
    assert js("game.s.phase==='roll' && game.s.turn===1 && game.p.pos===1")
    load("03-auction.json")
    page.fill(".auctionform input","100")
    dbl(".auctionform button")
    assert js("game.s.auction.bid===100 && game.s.auction.leader===0 && game.s.auction.bidder===1")
    dbl("#actions > button")
    assert js("game.s.phase==='end' && game.s.owners[4]===0 && game.s.turn===0")
    load("03-auction.json")
    page.wait_for_timeout(500)
    dbl("#actions > button")
    assert js("game.s.phase==='auction' && game.s.auction.bidder===1 && game.s.auction.passed.length===1")
    page.fill(".auctionform input","150")
    page.press(".auctionform input","Enter")
    assert js("game.s.owners[4]===1 && game.s.players[1].cash===14850")
    print("F01 · Ζαριά, αγορά, τέλος σειράς, προσφορά, πάσο και προσφορά με πληκτρολόγιο")

    for name in ("01-buy.json","02-card.json","03-auction.json","04-build.json","05-win.json"):
        load(name)
        for finish in [False,True] if name.startswith(("01","05")) else [False]:
            if finish:
                if name.startswith("01"):
                    page.press("#actions .primary","Enter")
                else:
                    page.get_by_role("button", name="Δήλωση χρεοκοπίας").click()
            old = js("game.s")
            target = save(page)
            upload(target)
            assert js("game.s") == old
            print("F02 · Εξαγωγή και επαναφόρτωση της φάσης", old['phase'])
    page.locator(".tile").nth(4).click()
    snap = "JSON.stringify([game.s,selected,localStorage.getItem(KEY),document.querySelector('#play').innerHTML])"
    previous = js(snap)
    # All negative imports use in-memory files and a disposable profile.
    invalid = json.loads(subprocess.check_output(["node", str(root / "QA/invalid-states.cjs")]))
    assert len(invalid)==42
    for i,case in enumerate(invalid,1):
        upload({"name":"invalid.json","mimeType":"application/json",
                "buffer":json.dumps(case["state"]).encode()})
        assert js(snap)==previous and len(alerts)==i,case["id"]
    print("F02/F03 · 42/42 απορρίψεις χωρίς αλλαγή σε παρτίδα, επιλογή, οθόνη ή αυτόματη αποθήκευση")
    alerts.clear()
    for data in [b"{", b" "*(2*1024*1024+1)]:
        upload({"name":"bad.json","mimeType":"application/json","buffer":data})
        assert js(snap) == previous
    assert "2 MB" in alerts[-1]
    js("() => {window.originalDetail=detail; detail=()=>{throw Error('forced failure')}}")
    load("02-card.json")
    assert js(snap)==previous and "forced failure" in alerts[-1] and len(alerts)==3
    js("() => {detail=window.originalDetail}")
    accept = False
    load("02-card.json")
    assert js(snap)==previous
    accept = True
    alerts.clear()
    print("F03 · Μη έγκυρο JSON, μέγεθος αρχείου, σφάλμα εμφάνισης και ακύρωση")

    load("04-build.json")
    state = js("game.s")
    ctx.close()
    ctx,page=session()
    js=page.evaluate
    page.click("#resume")
    assert js("game.s")==state
    js("""() => {window.setOriginal=Storage.prototype.setItem;
        Storage.prototype.setItem=()=>{throw new DOMException('Full','QuotaExceededError')};
        game.dice=()=>[1,2];}""")
    page.press("#actions button","Enter")
    assert page.is_visible("#storageWarning") and not page.is_visible("#saveStatus")
    assert js("JSON.parse(localStorage.getItem(KEY))")==state
    save(page)
    js("() => {Storage.prototype.setItem=window.setOriginal}")
    page.press("#actions button","Enter")
    assert not page.is_visible("#storageWarning") and page.is_visible("#saveStatus")
    assert js("JSON.parse(localStorage.getItem(KEY))")==js("game.s")
    print("F04 · Επανεκκίνηση με το ίδιο προφίλ, εξάντληση χώρου, εξαγωγή και ανάκτηση")

    storage = ctx.new_page()
    observe(storage)
    storage.add_init_script("""Object.defineProperty(window,'localStorage',{configurable:true,
      get(){throw new DOMException('Storage blocked','SecurityError')}})""")
    storage.goto(url)
    storage.click("#start")
    assert storage.is_visible("#storageWarning") and "JSON" in storage.inner_text("#storageWarning")
    state=storage.evaluate("game.s")
    storage.click("#new")
    assert storage.is_visible("#returnGame") and storage.is_enabled("#save")
    save(storage)
    storage.locator("#playerset select").nth(1).select_option("0")
    storage.click("#start")
    assert storage.inner_text("#setupError") and storage.evaluate("game.s")==state
    storage.locator("#playerset select").nth(1).select_option("1")
    accept=False
    storage.click("#start")
    accept=True
    assert storage.is_visible("#returnGame")
    storage.click("#returnGame")
    assert storage.evaluate("game.s")==state and storage.is_visible("#play")
    storage.close()
    print("F04/F05 · Αποκλεισμός αποθήκευσης, εξαγωγή από το μενού, λάθος πιόνια, ακύρωση και επιστροφή")

    js("""() => {
      const g=new Game([{name:'A',token:0},{name:'B',token:1}],()=>0.4);
      g.s.dice=[1,2];g.s.owners[13]=1;g.p.pos=8;
      g.s.decks.entoli=[6,...g.s.decks.entoli.filter(i=>i!==6)];g.land();activate(g);
    }""")
    page.press("#actions .primary","Enter")
    assert js("game.p.cash===14400 && !game.s.extra && game.s.dice.join()==='1,2'")
    assert page.is_visible("#utilityRoll") and "(3 + 3) × 100 = 600" in page.inner_text("#utilityRoll")
    upload(save(page))
    assert page.is_visible("#utilityRoll") and js("game.s.utilityDice.join()==='3,3'")
    page.press("#actions .primary","Enter")
    assert not page.is_visible("#utilityRoll") and js("game.s.turn===1")
    load("06-service.json")
    page.press("#actions .primary","Enter")
    assert js("""() => {
        const [a,b]=game.s.utilityDice, charge=100*(a+b);
        return game.s.dice.join()==='1,2' && !game.s.extra && game.p.cash===14000-charge &&
               game.s.players[1].cash===13500+charge && game.p.pos===13;
    }""")
    assert page.is_visible("#utilityRoll")
    print("F06 · Ζαριά υπηρεσίας, ποσό, αποθήκευση, σειρά και σενάριο 06")

    page.click("#new")
    page.select_option("#count","6")
    page.locator("#playerset input").first.fill("W"*28)
    page.locator("#playerset input").nth(1).fill("Ω"*28)
    page.click("#start")
    assert js("game.s.players.length===6 && game.p.name==='W'.repeat(28)")
    assert page.locator("#pieces .piece").count()==6
    previous_width = {1920:925,1366:613,1280:565,1024:613,960:500,851:453,768:748,390:370,640:620}
    for w,h in [(1920,1080),(1366,768),(1280,720),(1024,768),(960,600),(851,700),(768,1024),(390,844),(640,360)]:
        page.set_viewport_size({"width":w,"height":h})
        assert js("document.documentElement.scrollWidth<=innerWidth && $('active').scrollWidth <= $('active').clientWidth")
        page.evaluate("window.scrollTo(0,0)")
        box=page.locator("#board").bounding_box()
        width=box["width"]
        assert width>previous_width[w] and abs(box["height"]-width)<1, (w,h,box)
        if w>850:
            assert box["y"]>=0 and box["y"]+box["height"]<=h and box["x"]>=0
            assert box["x"]+width<=page.locator("#actions").bounding_box()["x"]
            assert js("""() => [...document.querySelectorAll('#tiles .tile')].every(button=>{
                const r=button.getBoundingClientRect();
                return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.tile')===button;
            })"""),(w,h)
            js("window.scrollTo(0,document.documentElement.scrollHeight)")
            assert abs(page.locator("#board").bounding_box()["y"]-box["y"])<1
            js("window.scrollTo(0,0)")
        page.click("#zoom")
        large = page.locator(".zoomimg").bounding_box()["width"]
        assert large >= width*1.99 and page.locator("#map .piece").count()==6
        assert js("document.activeElement.id==='pan' && $('pan').clientHeight>0")
        page.keyboard.press("+")
        assert page.locator(".zoomimg").bounding_box()["width"]>large
        pos=js("$('pan').scrollTop")
        if pos>0:
            page.keyboard.press("ArrowUp")
            assert js("$('pan').scrollTop")<pos
        if w==1366:
            area = page.locator("#pan").bounding_box()
            x,y = area["x"]+area["width"]/2, area["y"]+area["height"]/2
            before = js("$('pan').scrollTop")
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x, y+80, steps=4)
            page.mouse.up()
            assert js("$('pan').scrollTop") < before-70
            page.click("#zoomHere")
            assert js("$('pan').scrollTop") > before
        page.keyboard.press("Escape")
        page.wait_for_function("document.activeElement.id==='zoom' && !$('modal').open")
        print("F07/F09 · Πλάτος, ύψος, πλευρά ταμπλό και πλευρά σε μεγέθυνση",w,h,width,large)
    page.set_viewport_size({"width":1366,"height":768})
    page.locator(".tile").nth(3).focus()
    page.keyboard.press("Enter")
    assert js("document.activeElement===$('tiles').children[3] && selected===4")
    page.keyboard.press("ArrowRight")
    assert js("document.activeElement===$('tiles').children[4]")
    js("() => {game.dice=()=>[1,2]}")
    page.press("#actions button","Enter")
    assert js("document.activeElement===$('actions').firstElementChild && game.s.phase==='buy'")
    page.press("#actions .primary","Enter")
    page.locator("#actions button").last.press("Enter")
    assert page.get_by_role("dialog",name="Ανταλλαγή",exact=False).count()==1
    for title in ["Με ποιον","Δίνεις","Παίρνεις","Χρήματα"]:
        assert page.get_by_role("combobox",name=title,exact=True).count()==1
    page.keyboard.press("Escape")
    page.wait_for_function("document.activeElement===$('actions').lastElementChild")
    load("04-build.json")
    page.get_by_role("button",name="Διαχείριση περιουσίας").press("Enter")
    page.locator('[data-action="build"]').first.press("Enter")
    assert js("game.p.cash===13300 && document.activeElement.tagName==='BUTTON'")
    page.keyboard.press("Escape")
    page.wait_for_function("$('actions').contains(document.activeElement)")
    print("F08 · Θέση, ενέργεια, παράθυρο, ετικέτες και επιστροφή εστίασης")
    before = js("game.s")
    target = save(page)
    copy = Path(temp)/"Νέος φάκελος"
    copytree(root, copy)
    page.goto((copy/"index.html").as_uri())
    upload(target)
    assert js("game.s")==before
    js("localStorage.setItem(KEY,'{')")
    page.reload()
    assert page.is_hidden("#resume") and page.is_visible("#storageWarning")
    assert js("localStorage.getItem(KEY)")== "{"
    upload(target)
    assert js("game.s")==before and page.is_hidden("#storageWarning")
    print("F03/F04 · Αλλαγή φακέλου και ανάκτηση μετά από κατεστραμμένη αυτόματη αποθήκευση")

    page.goto((root/"Checklist.html").as_uri())
    assert page.locator("article").count()==16
    assert page.locator("a").first.get_attribute("href")=="index.html"
    page.locator("input").first.check()
    page.locator("input").last.check()
    page.fill("textarea","Δοκιμή 0.99")
    page.reload()
    assert page.inner_text("#score")=="2 / 16"
    assert page.locator("textarea").input_value()=="Δοκιμή 0.99"
    with page.expect_download() as dl:
        page.click("button")
    result = Path(temp)/"notes.txt"
    dl.value.save_as(result)
    txt=result.read_text(encoding="utf-8-sig")
    assert txt.count("[x]")==2 and txt.count("[ ]")==14 and "Δοκιμή 0.99" in txt and "0.99" in txt
    print("Λίστα ελέγχου · 16 βήματα, αποθήκευση επιλογών και εξαγωγή TXT")
    assert not errors and not alerts,(errors,alerts)
    ctx.close()
    print("Επιτυχία σε όλους τους ελέγχους χωρίς σύνδεση")
