# Qo'shimcha funksiyalar
import os, sys
from playwright.sync_api import sync_playwright
B='http://127.0.0.1:8089'; D=os.environ['SITE_DATA_DIR']; PW='Uzun-sinov-paroli-2026!'; res=[]
def ok(n,c): res.append(bool(c)); print(('OK  ' if c else 'XATO ')+n,flush=True)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(); pg.set_default_timeout(15000); pg.on('dialog',lambda d: d.accept('https://t.me/M_Khsanova') if d.type=='prompt' else d.accept())
    pg.goto(B+'/admin/setup'); pg.fill('[name=code]',open(D+'/setup_code.txt').read().strip()); pg.fill('[name=username]','mutabar'); pg.fill('[name=password]',PW); pg.fill('[name=password2]',PW); pg.click('text=Administrator yaratish')
    def login(pw):
        pg.goto(B+'/admin/login'); pg.fill('[name=username]','mutabar'); pg.fill('[name=password]',pw); pg.click('button:has-text("Kirish")')
    login(PW)
    T='input[aria-label="Sarlavha (O‘zbekcha)"]'
    pg.goto(B+'/admin/posts/edit'); pg.fill(T,'Kelajakdagi e’lon'); pg.fill('input[type=datetime-local]','2027-06-01T10:00')
    ed=pg.locator('.editor').first; ed.click(); pg.keyboard.type('Muhim matn'); pg.keyboard.press('Control+A'); pg.click('.tbar >> button:text-is("Qalin") >> nth=0')
    pg.keyboard.press('End'); pg.keyboard.press('Enter'); pg.locator('.tbar >> button:text-is("Rasm")').first.click(); pg.locator('dialog.picker .pitem',has_text='tadbir4.jpg').click()
    ed.click(position={'x':5,'y':5}); pg.keyboard.press('End'); pg.locator('.tbar >> button:text-is("Havola")').first.click()
    pg.click('button:has-text("E’lon qilish")'); ok('rejalashtirildi',pg.is_visible('text=Belgilangan vaqtda saytga chiqadi'))
    anon=br.new_page(); ok('rejalashtirilgan material hali ko‘rinmaydi',anon.goto(B+'/news/kelajakdagi-elon').status==404)
    pg.goto(B+'/admin/preview?id=1'); html=pg.inner_html('.entry .u.rich')
    ok('qalin matn, matn ichidagi rasm va havola saqlandi',('<b>' in html or '<strong>' in html) and 'src="/media/tadbir4.jpg"' in html and 't.me/M_Khsanova' in html); print('   ',html[:300])
    ok('matn ichidagi rasm yuklanadi',pg.evaluate("document.querySelector('.entry .u.rich img').naturalWidth")>0)
    pg.goto(B+'/admin/posts/edit?id=1'); ok('tahrirda rasm ko‘rinadi',pg.evaluate("document.querySelector('.editor img').naturalWidth")>0)
    pg.fill(T,'Saqlanmagan sarlavha'); pg.wait_for_timeout(1200); pg.goto(B+'/admin'); pg.goto(B+'/admin/posts/edit?id=1')
    pg.click('button:has-text("Qoralamani tiklash")'); ok('saqlanmagan qoralama tiklanadi',pg.input_value(T)=='Saqlanmagan sarlavha')
    # ikki oynada bir vaqtda tahrirlash
    c2=br.new_context(); c2.add_cookies(pg.context.cookies()); other=c2.new_page(); other.goto(B+'/admin/posts/edit?id=1'); other.click('.savebar button[value=keep]'); pg.click('.savebar button[value=keep]'); ok('ikki oynadagi tahrir to‘qnashuvi haqida ogohlantiradi',pg.is_visible('text=boshqa oynada'))
    # ko'p rasmni birdan qo'shish
    pg.goto(B+'/admin/posts/edit'); box=pg.locator('.field.list',has=pg.locator('.flabel',has_text='Rasmlar to‘plami')).first; box.locator('button:has-text("Bir nechta faylni")').click()
    for n in (5,6,7): pg.locator('dialog.picker .pitem',has_text=f'tadbir{n}.jpg').click()
    pg.click('button:has-text("Tanlanganlarni qo‘shish")'); ok('bir nechta rasm birdan qo‘shildi',box.locator('details.item').count()==3)
    # ro'yxatda joy almashtirish, nusxalash va o'chirish: ochiq qatorlar va matnlar adashmaydi
    pg.goto(B+'/admin/site/edit?part=section&id=gov'); lst=pg.locator('.field.list').first; items=lst.locator(':scope > .list > details.item')
    n=items.count(); a1=items.nth(0).locator(':scope > summary span').inner_text(); a2=items.nth(1).locator(':scope > summary span').inner_text()
    items.nth(0).locator(':scope > summary').click(); items.nth(0).locator('button:has-text("Pastga")').click()
    moved=items.nth(1); ok('ro‘yxatda joy almashadi, ochiq qator ochiqligicha qoladi',moved.get_attribute('open') is not None and moved.locator('input[aria-label="Nomi (O‘zbekcha)"]').input_value()==a1 and items.nth(0).locator(':scope > summary span').inner_text()==a2)
    moved.locator('button:has-text("Nusxalash")').click(); ok('element nusxalanadi',items.count()==n+1)
    items.nth(2).locator('button:has-text("O‘chirish")').click(); ok('element o‘chiriladi',items.count()==n)
    pg.click('.savebar button:has-text("Saqlash")'); anon.goto(B+'/gov'); names=anon.eval_on_selector_all('article.c h3 .u','e=>e.map(x=>x.textContent)'); ok('yangi tartib saytda ko‘rinadi',names[:2]==[a2,a1] and len(names)==n)
    errs=[]; anon.on('pageerror',lambda e: errs.append(str(e))); anon.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'fonts.g' not in m.text and 'ERR_' not in m.text else None)
    for u in ['/','/areas','/news','/projects','/videos','/leader']:
        anon.goto(B+u); anon.click('#lg'); anon.reload(); anon.wait_for_load_state('load')
    ok('React sahifalarni ikkala tilda xatosiz jonlantiradi',not errs); print('   ',errs[:3])
    anon.evaluate("localStorage.clear()")
    nojs=br.new_context(java_script_enabled=False).new_page(); nojs.goto(B+'/about'); ok('JavaScript o‘chiq bo‘lsa ham matn ko‘rinadi',nojs.is_visible('h2'))
    # dizayn va custom CSS
    pg.goto(B+'/admin/site/edit?part=design'); pg.fill('textarea.code','h2{letter-spacing:0}'); pg.click('.savebar button:has-text("Saqlash")'); anon.goto(B+'/about'); ok('qo‘shimcha CSS qo‘llanadi',anon.evaluate("getComputedStyle(document.querySelector('h2')).letterSpacing") in ('normal','0px'))
    pg.goto(B+'/admin/site/edit?part=site'); pg.locator('label.check',has_text='so‘nggi 3 ta').locator('input').check(); pg.click('.savebar button:has-text("Saqlash")')
    pg.goto(B+'/admin/site'); pg.locator('ul.rows li',has_text='Rahbar').locator('button:has-text("Yuqoriga")').click(); anon.goto(B+'/'); ids=anon.eval_on_selector_all('main section','e=>e.map(x=>x.id)'); ok('bo‘lim tartibi o‘zgaradi',ids.index('leader')<ids.index('videos'))
    pg.goto(B+'/admin/log'); ok('harakatlar jurnali yozilyapti',pg.is_visible('text=Birinchi administrator yaratildi'))
    pg.click('aside button:has-text("Chiqish")')
    pg.goto(B+'/admin/reset'); pg.fill('[name=code]',open(D+'/reset_code.txt').read().strip()); pg.fill('[name=username]','mutabar'); pg.fill('[name=password]','Tiklangan-uzun-parol-55'); pg.click('button:has-text("Parolni yangilash")'); login('Tiklangan-uzun-parol-55'); ok('parol server fayli orqali tiklanadi',pg.is_visible('h1:has-text("Bosh panel")'))
    ok('ishlatilgan tiklash kodi o‘chiriladi',not os.path.exists(D+'/reset_code.txt'))
    pg.set_viewport_size({'width':1360,'height':900}); pg.goto(B+'/admin/site'); pg.screenshot(path='/tmp/shots/site.png')
    pg.goto(B+'/admin/media'); pg.screenshot(path='/tmp/shots/media.png')
    anon.set_viewport_size({'width':1360,'height':900}); anon.goto(B+'/'); anon.screenshot(path='/tmp/shots/home.png')
print(sum(res),'/',len(res)); sys.exit(0 if all(res) else 1)
