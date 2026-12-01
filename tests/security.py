# Tashqaridan va ichkaridan hujum urinishlari
import os, re, sys, json, io, time, secrets, glob, urllib.request, urllib.parse, http.cookiejar, subprocess
SERVER=open('dist/server.mjs','rb').read(); B='http://127.0.0.1:8089'; D=os.environ['SITE_DATA_DIR']; PW='Uzun-sinov-paroli-2026!'
res=[]
def ok(n,c,extra=''): res.append(bool(c)); print(('OK  ' if c else 'XATO ')+n+('' if c else ' '+str(extra)[:300]),flush=True)
class NR(urllib.request.HTTPRedirectHandler):
    def redirect_request(*a,**k): return None
class S:
    def __init__(s): s.jar=http.cookiejar.CookieJar(); s.o=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(s.jar),NR)
    def req(s,path,data=None,headers=None,method=None):
        if isinstance(data,dict): data=urllib.parse.urlencode(data).encode()
        r=urllib.request.Request(B+path,data=data,headers=headers or {},method=method)
        try: x=s.o.open(r)
        except urllib.error.HTTPError as e: x=e
        return x.getcode(), x.headers, x.read().decode('utf-8','replace')
    def csrf(s,path):
        h=s.req(path)[2]; return (re.search(r'name="_csrf" value="([a-f0-9]+)"',h) or re.search(r'data-csrf="([a-f0-9]+)"',h)).group(1)
    def post(s,path,fields,page=None,**k): f=dict(fields); f['_csrf']=s.csrf(page or path); return s.req(path,f,**k)
    def upload(s,name,content,page='/admin/media'):
        b='----x'+secrets.token_hex(8); parts=b''
        for k,v in {'_csrf':s.csrf(page),'upload_id':secrets.token_hex(16),'index':0,'total':1,'size':len(content),'name':name}.items():
            parts+=f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
        parts+=f'--{b}\r\nContent-Disposition: form-data; name="chunk"; filename="chunk"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode()+content+f'\r\n--{b}--\r\n'.encode()
        c,h,body=s.req('/admin/media/chunk',parts,{'Content-Type':'multipart/form-data; boundary='+b}); 
        try: return c,json.loads(body)
        except Exception: return c,{'raw':body}
a=S(); a.req('/admin/setup')
code=open(D+'/setup_code.txt').read().strip()
a.post('/admin/setup',{'code':code,'username':'mutabar','password':'qisqa','password2':'qisqa'}); ok('qisqa parol qabul qilinmaydi','setup' in a.req('/admin/login')[1].get('Location',''))
a.post('/admin/setup',{'code':code,'username':'mutabar','password':PW,'password2':PW})
anon=S()
ok('o‘rnatilgandan keyin setup yopiq',anon.req('/admin/setup')[0]==303)
paths=['','posts','posts/edit','pages','media','media/list','site','site/edit?part=hero','site/history','users','account','backup','log','preview?id=1','help']
bad=[(p,anon.req('/admin/'+p)[0]) for p in paths]; ok('kirmasdan admin sahifalari ochilmaydi',all(c in (303,401) for _,c in bad),bad)
tok=anon.csrf('/admin/login')
c=[anon.req('/admin/'+p,{'_csrf':tok,'act':'add','id':'1'})[0] for p in ['users','posts','media/action','media/chunk','backup','site']]; ok('kirmasdan hech narsa o‘zgartirib bo‘lmaydi',all(x in (303,401) for x in c),c)
c,h,_=a.post('/admin/login',{'username':'mutabar','password':PW}); ok('to‘g‘ri parol bilan kirish',c==303)
raw=[v for k,v in h.items() if k.lower()=='set-cookie']; ok('cookie HttpOnly va SameSite=Strict',raw and all('HttpOnly' in x and 'SameSite=Strict' in x for x in raw),raw)
c,h,_=S().req('/admin/login',headers={'X-Forwarded-Proto':'https'}); ok('TRUST_PROXY o‘chiqligida soxta proksi sarlavhasi e’tiborga olinmaydi',not h.get('Strict-Transport-Security'))
B2,B=B,'http://127.0.0.1:8090'; c,h,_=S().req('/admin/login',headers={'X-Forwarded-Proto':'https'}); B=B2; ok('HTTPS’da cookie Secure, HSTS yoqiladi','secure' in h.get('Set-Cookie','').lower() and '__Host-sid=' in h.get('Set-Cookie','') and h.get('Strict-Transport-Security'))
c,h,_=anon.req('/'); csp=h.get('Content-Security-Policy','')
ok('xavfsizlik sarlavhalari',"script-src 'self';" in csp and "frame-ancestors 'none'" in csp and h.get('X-Content-Type-Options')=='nosniff' and h.get('X-Frame-Options')=='DENY' and not h.get('X-Powered-By') and not h.get('Set-Cookie'),dict(h))
t=a.csrf('/admin/posts')
ok('CSRF belgisiz so‘rov rad etiladi',a.req('/admin/posts',{'act':'trash','id':'1'})[0]==403)
ok('soxta CSRF belgisi rad etiladi',a.req('/admin/posts',{'_csrf':'0'*64,'act':'trash','id':'1'})[0]==403)
ok('begona saytdan (Origin) so‘rov rad etiladi',a.req('/admin/posts',{'_csrf':t,'act':'trash','id':'1'},{'Origin':'https://evil.example'})[0]==403)
# saqlangan XSS
X='</script><script>alert(1)</script>"><img src=x onerror=alert(1)>'
entry={'title':{'uz':X,'en':X},'excerpt':{'uz':X},'body':{'uz':X+'<a href="javascript:alert(1)">x</a><p onclick=alert(1)>salom</p>'},'cover':'../../app/data/site.sqlite','videos':[{'youtube':'https://evil.example/watch?v=aaaaaaaaaaa'}],'files':[{'file':'uploads/../../app/bootstrap.php'}],'status':'published','type':'news','slug':'../../etc'}
c,h,body=a.post('/admin/posts/edit',{'id':'0','rev':'0','go':'publish','json':json.dumps(entry)},page='/admin/posts/edit'); ok('material saqlandi',c==303,body)
pages=[anon.req('/news')[2],anon.req('/news/etc')[2],a.req('/admin/posts')[2],a.req('/admin/posts/edit?id=1')[2],a.req('/admin')[2]]
ok('saqlangan XSS ishlamaydi',all('<script>alert' not in p and '<img src=x' not in p and 'href="javascript' not in p and 'onclick=' not in re.sub(r'<script type="application/json".*?</script>','',p,flags=re.S) for p in pages))
ok('zararli yo‘llar saqlanmaydi','site.sqlite' not in pages[1] and 'bootstrap.php' not in pages[1] and 'evil.example/watch' not in pages[1])
# qidiruvdagi hujumlar
for q in ["' OR 1=1--",'"><script>alert(1)</script>','%','_\\']:
    c,_,p=anon.req('/news?q='+urllib.parse.quote(q)); ok('qidiruv xavfsiz: '+q,c==200 and '<script>alert' not in p and 'class="post"' not in p,p[-500:])
ok('massiv parametrlar xatoga olib kelmaydi',anon.req('/news?q[]=1&type[]=x&page[]=2')[0]==200 and a.req('/admin/posts?q[]=1&page[]=a')[0]==200 and anon.req('/admin/login',{'_csrf':anon.csrf('/admin/login'),'username[]':'a','password[]':'b'})[0] in (200,429))
ok('SQL in’eksiya manzilda ishlamaydi',anon.req("/news/x'%20OR%201=1--")[0]==404)
leaks=['/app/data/site.sqlite','/../app/data/site.sqlite','/%2e%2e/app/data/site.sqlite','/data/site.sqlite','/.htaccess','/uploads/.htaccess','/app/bootstrap.php','/..%2f..%2fetc%2fpasswd','/dist/server.mjs','/package.json','/src/server/main.jsx','/data/setup_code.txt','/uploads/../site.sqlite','/uploads/..%2fsite.sqlite','/media/..%2f..%2fdata%2fsite.sqlite','/assets/..%2f..%2fpackage.json','/seed/content.json','/error.log']
bad=[p for p in leaks if (lambda r: r[0]==200 or 'SQLite format' in r[2] or 'root:' in r[2])(anon.req(p))]; ok('maxfiy fayllar tashqaridan o‘qilmaydi',not bad,bad)
# zararli fayl yuklash
shell=b'<?php system($_GET["c"]); ?>'
for name in ['shell.php','shell.phtml','shell.PhP','shell.phar','x.svg','x.html','.htaccess','x.php.','shell.jpg','shell.pdf','shell.mp4','shell.docx']:
    c,r=a.upload(name,shell); ok('rad etildi: '+name,c==400 and 'error' in r,(c,r))
jpg=open('public/media/tadbir1.jpg','rb').read()
c,r=a.upload('../../index.php.jpg',jpg+shell); p=r.get('item',{}).get('path','')
ok('rasm ichiga yashirilgan kod tozalanadi, nom tasodifiy',c==200 and re.match(r'uploads/\d{4}/\d\d/[a-f0-9]{24}\.jpg$',p) and b'<?php' not in open(D+'/'+p,'rb').read(),r)
ok('server fayli o‘zgarmagan',open('dist/server.mjs','rb').read()==SERVER)
c,r=a.upload('big.jpg',b'x'*(1048576+10)); ok('chegaradan katta bo‘lak rad etiladi',c==400,r)
# zararli zaxira fayli
evil={'format':'tym-backup-1','content':json.loads(open('seed/content.json').read()),'entries':[],'media':[{'path':'../../app/bootstrap.php','kind':'image','name':'x','created':1},{'path':'index.php','kind':'file','name':'x','created':1}]}
evil['content']['hero']['url1']='javascript:alert(1)'; evil['content']['design']={'navy':'red;}</style><script>','custom_css':'</style><script>alert(1)</script>'}
b='----y'; body=(''.join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k,v in {'_csrf':a.csrf('/admin/backup'),'act':'restore','current':PW}.items())+f'--{b}\r\nContent-Disposition: form-data; name="backup"; filename="backup.json"\r\n\r\n'+json.dumps(evil)+f'\r\n--{b}--\r\n').encode()
a.req('/admin/backup',body,{'Content-Type':'multipart/form-data; boundary='+b}); home=anon.req('/')[2]
ok('zararli zaxira tozalanadi','javascript:alert' not in home and '<script>alert' not in home and 'bootstrap.php' not in a.req('/admin/media')[2])
ok('Host sarlavhasi orqali in’eksiya yo‘q','<script' not in anon.req('/sitemap.xml',headers={'Host':'x"><script>'})[2])

def raw(data):
    import socket
    s=socket.create_connection(('127.0.0.1',8089),timeout=5); s.sendall(data); out=b''
    try:
        while True:
            x=s.recv(4096)
            if not x: break
            out+=x
    except Exception: pass
    s.close(); return out.split(b'\r\n')[0]
for bad in [b'GET /%E0%A4%A HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n', b'GET //// HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n', b'GET /\x00 HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n', b'GET /news?page=99999999999999999999 HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n', b'OPTIONS * HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n', b'GET /uploads/%00.png HTTP/1.1\r\nHost: a\r\nConnection: close\r\n\r\n']:
    line=raw(bad); ok('buzuq so‘rov serverni yiqitmaydi: '+repr(bad[:30]),b' 500 ' not in line and anon.req('/about')[0]==200,line)
for pth in ['/__proto__','/constructor','/admin/constructor','/admin/__proto__','/news?type=__proto__','/news?type=constructor','/admin/site/edit?part=constructor','/admin/site/edit?part=__proto__']:
    c=a.req(pth)[0]; ok('prototip nomlari xatoga olib kelmaydi: '+pth,c in (200,303,404),c)
r=a.post('/admin/posts',{'act':'constructor','id':'1'}); ok('noma’lum amal rad etiladi',r[0]==303)
big=b'a='+b'x'*(200*1024)
try: c=S().req('/admin/login',big)[0]
except Exception as e: c='uzildi'
ok('kirmagan foydalanuvchining katta so‘rovi qabul qilinmaydi',c in (413,'uzildi'),c)
c,h,_=anon.req('/media/video3.mp4',headers={'Range':'bytes=0-99'}) if False else (None,None,None)
rq=urllib.request.urlopen(urllib.request.Request(B+'/media/video3.mp4',headers={'Range':'bytes=10-109'})); ok('video qismlab beriladi (Range)',rq.status==206 and len(rq.read())==100)
ok('noto‘g‘ri Range rad etiladi',anon.req('/media/video3.mp4',headers={'Range':'bytes=999999999-'})[0]==416)
ok('server hanuz ishlayapti',anon.req('/')[0]==200)
# yashirin ma'lumot sahifa kodiga (React ma'lumotlariga) chiqmaydi
a.post('/admin/posts/edit',{'id':'0','rev':'0','go':'draft','json':json.dumps({'title':{'uz':'QORALAMA-SIRI-91'},'body':{'uz':'<p>QORALAMA-SIRI-92</p>'},'type':'news'})},page='/admin/posts/edit')
a.post('/admin/posts/edit',{'id':'0','rev':'0','go':'publish','json':json.dumps({'title':{'uz':'KELAJAK-SIRI-93'},'published_at':'2099-01-01T10:00','type':'news'})},page='/admin/posts/edit')
h=a.req('/admin/site')[2]; rev=re.search(r'name="rev" value="(\d+)"',h).group(1)
a.post('/admin/site',{'act':'add','title':'YASHIRIN-SIRI-94','rev':rev},page='/admin/site')
allpages=''.join(anon.req(p)[2] for p in ['/','/news','/about','/projects','/open','/sitemap.xml','/yashirin-siri-94','/news/qoralama-siri-91','/news/kelajak-siri-93','/news?q=siri'])
found=[x for x in ['QORALAMA-SIRI','KELAJAK-SIRI','YASHIRIN-SIRI'] if x in allpages]; ok('qoralama, rejalashtirilgan material va yashirin bo‘lim tashqariga chiqmaydi',not found,found)
data=json.loads(re.search(r'<script type="application/json" id="page-data">(.*?)</script>',anon.req('/')[2],re.S).group(1))
ok('brauzerga faqat sahifaga kerakli ma’lumot yuboriladi',sorted(data)==['nav','page','site'] and sorted(data['site'])==['footer','logo','name'],list(data))
dbtext=open(D+'/site.sqlite','rb').read(); ok('parol bazada ochiq saqlanmaydi, scrypt xeshi turadi',PW.encode() not in dbtext and b'scrypt$32768$8$3$' in dbtext)
ok('baza fayli faqat egasi uchun ochiq', os.name=='nt' or oct(os.stat(D+'/site.sqlite').st_mode)[-3:]=='600')
# sessiyalar
a2=S(); a2.post('/admin/login',{'username':'mutabar','password':PW}); ok('ikkinchi qurilmadan kirish',a2.req('/admin/account')[0]==200)
NEW='Yangi-juda-uzun-parol-99'; a.post('/admin/account',{'act':'password','current':PW,'password':NEW,'password2':NEW})
ok('parol o‘zgarganda boshqa sessiya yopiladi',a2.req('/admin/account')[0]==303 and a.req('/admin/account')[0]==200)
old=[c.value for c in a.jar]; a.post('/admin/logout',{},page='/admin/account'); z=S(); ok('chiqqandan keyin eski cookie ishlamaydi',z.req('/admin',headers={'Cookie':'sid='+old[0]})[0]==303)
# sessiyani oldindan belgilash
z=S(); c,h,_=z.req('/admin/login',headers={'Cookie':'sid=hujumchi123'}); ok('hujumchi bergan sessiya raqami qabul qilinmaydi','sid=' in h.get('Set-Cookie','') and 'hujumchi123' not in h.get('Set-Cookie',''))
# parolni taxmin qilish
br=S(); codes=[br.post('/admin/login',{'username':'mutabar','password':'xato-parol-%d'%i})[0] for i in range(12)]; ok('parolni ketma-ket taxmin qilish bloklanadi',429 in codes and codes.index(429)<=8,codes)
ok('blok paytida to‘g‘ri parol ham o‘tmaydi',br.post('/admin/login',{'username':'mutabar','password':NEW})[0]==429)
rs=S(); codes=[rs.post('/admin/reset',{'code':'x'*24,'username':'mutabar','password':PW})[0] for i in range(9)]; ok('tiklash kodini taxmin qilish bloklanadi',429 in codes,codes)
r=subprocess.run([sys.executable,'tests/sanitize_test.py'],capture_output=True,text=True); print(r.stdout.strip()); ok('HTML tozalagich sinovi',r.returncode==0)
print(sum(res),'/',len(res)); sys.exit(0 if all(res) else 1)
