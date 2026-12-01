# Admin panelni haqiqiy brauzerda boshidan oxirigacha sinash
import os, sys, glob, re
from playwright.sync_api import sync_playwright
B='http://127.0.0.1:8089'; D=os.environ['SITE_DATA_DIR']; S='/tmp/shots'; os.makedirs(S,exist_ok=True)
PW='Uzun-sinov-paroli-2026!'
open('/tmp/hujjat.pdf','wb').write(b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n')
res=[]; errs=[]
def ok(name,cond): res.append((name,bool(cond))); print(('OK  ' if cond else 'XATO ')+name,flush=True)
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page(viewport={'width':1360,'height':900}); pg.set_default_timeout(15000)
    pg.on('pageerror',lambda e: errs.append(str(e)))
    pg.on('console',lambda m: errs.append(m.text+' @ '+pg.url) if m.type=='error' and 'fonts.g' not in m.text and 'ERR_' not in m.text else None)
    pg.on('dialog',lambda d: d.accept())
    pg.goto(B+'/admin'); ok('birinchi sozlash sahifasi','/admin/setup' in pg.url); pg.screenshot(path=S+'/setup.png')
    def setup(code):
        pg.fill('[name=code]',code); pg.fill('[name=username]','mutabar'); pg.fill('[name=password]',PW); pg.fill('[name=password2]',PW); pg.click('text=Administrator yaratish')
    setup('xato-kod'); ok('noto‘g‘ri o‘rnatish kodi rad etildi',pg.is_visible('text=O‘rnatish kodi noto‘g‘ri'))
    setup(open(D+'/setup_code.txt').read().strip()); ok('administrator yaratildi','/admin/login' in pg.url)
    pg.fill('[name=username]','mutabar'); pg.fill('[name=password]','notogri-parol-123'); pg.click('button:has-text("Kirish")'); ok('xato parol rad etildi',pg.is_visible('text=Login yoki parol noto‘g‘ri'))
    pg.fill('[name=username]','mutabar'); pg.fill('[name=password]',PW); pg.click('button:has-text("Kirish")'); ok('kirish',pg.is_visible('h1:has-text("Bosh panel")')); pg.screenshot(path=S+'/dashboard.png',full_page=True)
    # media yuklash (bo‘laklab: video 1 MB dan katta)
    pg.goto(B+'/admin/media')
    with pg.expect_navigation(timeout=60000): pg.set_input_files('#drop-input',['public/media/tadbir1.jpg','public/media/video3.mp4','/tmp/hujjat.pdf'])
    ups=[f for f in glob.glob(D+'/uploads/*/*/*')]
    ok('3 ta fayl yuklandi',len(ups)==3)
    v=[f for f in ups if f.endswith('.mp4')]; ok('katta video bo‘laklardan butun yig‘ildi',v and open(v[0],'rb').read()==open('public/media/video3.mp4','rb').read())
    # yangilik yaratish
    pg.goto(B+'/admin/posts/edit')
    pg.fill('input[aria-label="Sarlavha (O‘zbekcha)"]','Sinov yangiligi: yoshlar uchun o‘quv mashg‘uloti')
    pg.fill('textarea[aria-label="Qisqa mazmuni (ro‘yxatlarda ko‘rinadi) (O‘zbekcha)"]','Qisqa mazmun matni.')
    ed=pg.locator('.editor').first; ed.click(); pg.keyboard.type('Asosiy matnning birinchi xatboshisi.')
    def pick(btn_locator, name):
        btn_locator.click(); pg.locator('dialog.picker .pitem',has_text=name).first.click()
    pick(pg.locator('.field.image button:has-text("Tanlash yoki yuklash")').first,'tadbir2.jpg')
    for label in ['Rasmlar to‘plami','Videolar','Biriktirilgan fayllar']:
        box=pg.locator('.field.list',has=pg.locator('.flabel',has_text=label)).first
        box.locator('button:has-text("Yangi element qo‘shish")').click()
        kind={'Rasmlar to‘plami':('image','tadbir3.jpg'),'Videolar':('video','video3.mp4'),'Biriktirilgan fayllar':('file','hujjat.pdf')}[label]
        pick(box.locator(f'.field.{kind[0]} button:has-text("Tanlash yoki yuklash")'),kind[1])
    pg.screenshot(path=S+'/editor.png',full_page=True)
    pg.click('button:has-text("E’lon qilish")'); ok('yangilik saqlandi',pg.is_visible('text=Saqlandi va saytda e’lon qilindi'))
    pub=br.new_page(viewport={'width':1360,'height':900}); pub.on('pageerror',lambda e: errs.append(str(e)))
    pub.goto(B+'/news'); ok('yangiliklar ro‘yxatida bor',pub.is_visible('text=Sinov yangiligi')); pub.screenshot(path=S+'/news.png',full_page=True)
    ok('tashrifchiga cookie qo‘yilmaydi',pub.context.cookies()==[] if False else 'set-cookie' not in pub.request.get(B+'/news').headers)
    pub.click('.post a'); ok('yangilik sahifasi: matn, rasm, video, fayl',pub.is_visible('.u.rich >> text=Asosiy matnning') and pub.locator('.entry .gal img').count()==1 and pub.locator('.entry video').count()==1 and pub.locator('.files a').count()==1); pub.screenshot(path=S+'/post.png',full_page=True)
    pub.goto(B+'/news?q=mashg%E2%80%98ulot'); ok('qidiruv',pub.locator('.post').count()==1)
    pub.goto(B+'/news?type=report'); ok('tur bo‘yicha saralash',pub.locator('.post').count()==0)
    # saytni tahrirlash va tarixdan qaytarish
    pg.goto(B+'/admin/site'); pg.screenshot(path=S+'/site.png',full_page=True)
    pg.goto(B+'/admin/site/edit?part=section&id=gov'); t=pg.locator('input[aria-label="Bo‘lim sarlavhasi (O‘zbekcha)"]'); t.fill('Boshqaruv tuzilmasi (sinov)'); pg.click('.savebar button:has-text("Saqlash")')
    pub.goto(B+'/gov'); ok('bo‘lim sarlavhasi o‘zgardi',pub.is_visible('text=Boshqaruv tuzilmasi (sinov)'))
    pg.goto(B+'/admin/site/history'); pg.locator('button:has-text("qaytarish")').first.click(); pub.reload(); ok('tarixdan qaytarildi',not pub.is_visible('text=(sinov)'))
    # katta bo‘lim (yo‘nalishlar) saqlanganda hech narsa yo‘qolmaydi
    pg.goto(B+'/admin/site/edit?part=section&id=areas'); pg.click('.savebar button:has-text("Saqlash")')
    for part in ['site','hero','facts','design']:
        pg.goto(B+'/admin/site/edit?part='+part); pg.click('.savebar button:has-text("Saqlash")')
    for sid in ['about','goals','projects','course','videos','leader','open','contact']:
        pg.goto(B+'/admin/site/edit?part=section&id='+sid); pg.click('.savebar button:has-text("Saqlash")')
    # yangi bo‘lim va sahifa
    pg.goto(B+'/admin/site'); pg.fill('[name=title]','Hamkorlarimiz'); pg.click('button:has-text("Bo‘lim qo‘shish")'); ok('yangi bo‘lim yaratildi','id=hamkorlarimiz' in pg.url)
    pub.goto(B+'/hamkorlarimiz'); ok('yashirin bo‘lim tashrifchiga ko‘rinmaydi',pub.is_visible('text=Sahifa topilmadi'))
    pg.locator('label.check',has_text='Bo‘limni saytda ko‘rsatish').locator('input').check(); pg.click('.savebar button:has-text("Saqlash")'); pub.goto(B+'/hamkorlarimiz'); ok('yangi bo‘lim ko‘rindi',pub.is_visible('h2:has-text("Hamkorlarimiz")'))
    pg.goto(B+'/admin/site'); li=pg.locator('ul.rows li',has_text='Hamkorlarimiz'); li.locator('button:has-text("O‘chirish")').click(); ok('bo‘lim o‘chirildi',pg.locator('ul.rows li',has_text='Hamkorlarimiz').count()==0)
    pg.goto(B+'/admin/pages/edit'); pg.fill('input[aria-label="Sarlavha (O‘zbekcha)"]','Volontyorlar uchun'); pg.locator('label.check',has_text='Menyuda ko‘rsatish').locator('input').check(); pg.click('button:has-text("E’lon qilish")'); pub.goto(B+'/'); ok('yangi sahifa menyuda',pub.locator('nav a',has_text='Volontyorlar uchun').count()==1)
    # chiqindi qutisi
    pg.goto(B+'/admin/pages'); pg.check('input[name="ids[]"]'); pg.select_option('select[name=act]','trash'); pg.click('button:has-text("Tanlanganlarga")'); pub.reload(); ok('chiqindiga tashlangan sahifa yashirildi',pub.locator('nav a',has_text='Volontyorlar').count()==0)
    # ishlatilayotgan fayl o‘chmaydi
    pg.goto(B+'/admin/media?q=hujjat'); pg.locator('button:has-text("O‘chirish")').first.click(); ok('ishlatilayotgan fayl himoyalangan',pg.is_visible('text=u ishlatilmoqda'))
    # 2 bosqichli himoya
    import hmac,hashlib,struct,time,base64
    def totp(s,off=0):
        h=hmac.new(base64.b32decode(s),struct.pack('>Q',int(time.time())//30+off),hashlib.sha1).digest(); o=h[19]&15
        return '%06d'%((struct.unpack('>I',h[o:o+4])[0]&0x7fffffff)%1000000)
    pg.goto(B+'/admin/account'); pg.locator('form:has(input[value="2fa_start"]) [name=current]').fill(PW); pg.click('button:has-text("Himoyani yoqish")')
    sec=pg.inner_text('.secret').replace(' ',''); pg.fill('[name=code]',totp(sec,-1)); pg.click('button:has-text("Tasdiqlash va yoqish")'); ok('2 bosqichli himoya yoqildi',pg.locator('ul.codes li').count()==8)
    rec=pg.locator('ul.codes li').first.inner_text(); pg.click('aside button:has-text("Chiqish")')
    def login():
        pg.fill('[name=username]','mutabar'); pg.fill('[name=password]',PW); pg.click('button:has-text("Kirish")')
    login(); ok('kod so‘raladi','/admin/2fa' in pg.url)
    pg.goto(B+'/admin/posts'); ok('kodsiz panelga kirib bo‘lmaydi','/admin/login' in pg.url)
    login(); pg.fill('[name=code]','000000'); pg.click('button:has-text("Tasdiqlash")'); ok('xato kod rad etildi',pg.is_visible('text=Kod noto‘g‘ri'))
    code=totp(sec); pg.fill('[name=code]',code); pg.click('button:has-text("Tasdiqlash")'); ok('to‘g‘ri kod bilan kirildi',pg.is_visible('aside'))
    pg.click('aside button:has-text("Chiqish")'); login(); pg.fill('[name=code]',code); pg.click('button:has-text("Tasdiqlash")'); ok('ishlatilgan kod qayta o‘tmaydi',pg.is_visible('text=Kod noto‘g‘ri'))
    pg.fill('[name=code]',rec); pg.click('button:has-text("Tasdiqlash")'); ok('zaxira kod ishlaydi',pg.is_visible('aside'))
    # muharrir roli
    pg.goto(B+'/admin/users'); f=pg.locator('form:has(input[value="add"])'); f.locator('[name=username]').fill('muharrir'); f.locator('[name=password]').fill('Boshqa-uzun-parol-77'); f.locator('[name=current]').fill(PW); f.locator('button').click(); ok('muharrir qo‘shildi',pg.is_visible('text=Foydalanuvchi qo‘shildi'))
    c2=br.new_context(); e=c2.new_page(); e.goto(B+'/admin/login'); e.fill('[name=username]','muharrir'); e.fill('[name=password]','Boshqa-uzun-parol-77'); e.click('button:has-text("Kirish")')
    codes=[e.goto(B+'/admin/'+x).status for x in ['site','users','backup','log','site/edit?part=design']]; ok('muharrir admin bo‘limlariga kira olmaydi',codes==[403]*5)
    ok('muharrir postlarga kiradi',e.goto(B+'/admin/posts').status==200)
    # zaxira va tiklash
    pg.goto(B+'/admin/backup'); f=pg.locator('form:has(input[value="download"])'); f.locator('[name=current]').fill(PW)
    with pg.expect_download() as dl: f.locator('button').click()
    dl.value.save_as('/tmp/backup.zip'); import zipfile; z=zipfile.ZipFile('/tmp/backup.zip'); js=z.read('backup.json').decode(); ok('zaxira nusxa, parollarsiz','backup.json' in z.namelist() and 'scrypt$' not in js and 'password' not in js and len(z.namelist())==19 and z.testzip() is None)
    open('/tmp/backup.json','w').write(js); f=pg.locator('form:has(input[value="restore"])'); f.locator('[name=backup]').set_input_files('/tmp/backup.json'); f.locator('[name=current]').fill(PW); f.locator('button').click(); ok('zaxiradan tiklash',pg.is_visible('text=Sayt matnlari tiklandi'))
    for x in ['help','log','account','users','media','posts','']:
        pg.goto(B+'/admin/'+x)
        if x in ('media','posts'): pg.screenshot(path=S+f'/{x}.png',full_page=True)
    # mobil
    m=br.new_page(viewport={'width':390,'height':800})
    wide=[]
    for u in ['/','/about','/goals','/news','/contact','/leader']:
        m.goto(B+u); 
        if m.evaluate('document.documentElement.scrollWidth')>391: wide.append(u)
    ok('telefonda sahifalar yon tomonga chiqmaydi '+str(wide),not wide)
    m.goto(B+'/goals'); m.screenshot(path=S+'/m_goals.png')
    m.click('#lg'); m.goto(B+'/about'); ok('til tanlovi sahifalar orasida saqlanadi',m.is_visible('text=Who we are'))
    m.click('#lg'); m.goto(B+'/areas'); m.click('button.more >> nth=0'); ok('vazifalar oynasi ochiladi',m.is_visible('dialog[open]'))
    pg.set_viewport_size({'width':390,'height':800}); pg.goto(B+'/admin/site/edit?part=hero'); ok('admin telefonda sig‘adi',pg.evaluate('document.documentElement.scrollWidth')<=391); pg.screenshot(path=S+'/m_admin.png')
    pg.set_viewport_size({'width':1360,'height':900})
    for u,n in [('/','home'),('/goals','goals'),('/leader','leader')]:
        pub.goto(B+u); pub.screenshot(path=S+f'/{n}.png')
ok('brauzerda JS/CSP xatolari yo‘q',not [x for x in errs if '404' not in x and '403' not in x and '429' not in x])
for x in errs: print('  konsol:',x[:200])
print(sum(r for _,r in res),'/',len(res)); sys.exit(0 if all(r for _,r in res) else 1)
