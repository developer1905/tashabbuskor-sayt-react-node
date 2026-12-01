# Matn va havola tozalagichini zararli namunalar bilan sinash: natijani haqiqiy brauzer tahlil qiladi
import json, random, subprocess, sys
from playwright.sync_api import sync_playwright
BAD=['<script>alert(1)</script>','<img src=x onerror=alert(1)>','<a href="javascript:alert(1)">x</a>','<a href="JaVaScRiPt:alert(1)">x</a>','<a href="java&#9;script:alert(1)">x</a>','<a href="&#106;avascript:alert(1)">x</a>',
 '<a href="data:text/html,<script>alert(1)</script>">x</a>','<a href="//evil.example">x</a>','<svg onload=alert(1)><circle/></svg>','<iframe src="https://evil.example"></iframe>','<p style="x:expression(alert(1))" onclick="alert(1)">x</p>',
 '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>','<noscript><p title="</noscript><img src=x onerror=alert(1)>">','<img src="uploads/../../data/site.sqlite">','<img src="https://evil.example/t.png">','<form action="https://evil.example"><input name=p></form>',
 '"><script>alert(1)</script>','<p>a</p><!--<script>alert(1)</script>-->','<a href="https://ok.example/&quot; onmouseover=&quot;alert(1)">x</a>','<template><img src=x onerror=alert(1)></template>','<object data="x"></object><base href="https://evil.example/"><meta http-equiv=refresh content="0;url=https://evil.example">',
 '<scr<script>ipt>alert(1)</script>','<<img src=x onerror=alert(1)>>','<img src="media/a.png" alt=\'"><script>alert(1)</script>\'>','<a href=javascript&colon;alert(1)>x</a>','<img/src=x/onerror=alert(1)>','<p/onclick=alert(1)>x</p>','<script\n>alert(1)</script\n>','<ScRiPt>alert(1)</sCrIpT >','<style>*{}</style><b>ok','<!--><img src=x onerror=alert(1)>-->','<![CDATA[<img src=x onerror=alert(1)>]]>','<title></title><iframe srcdoc="&lt;script&gt;alert(1)&lt;/script&gt;">','<a title=">" href="javascript:alert(1)">x</a>','\x00<script>alert(1)</script>','<constructor><__proto__>x</__proto__></constructor>','&constructor;&__proto__;&#0;&#xD800;&#99999999;']
PIECES=['<','>','/','"',"'",'=',' ','a','p','img','script','svg','style','href','src','onerror','javascript:','alert(1)','<!--','-->','&lt;','&#60;','&','#','media/a.png','math','table','noscript','template','textarea','div','br','li','ul','!',':','\n','\t','`']
random.seed(7)
fuzz=[''.join(random.choice(PIECES) for _ in range(random.randint(3,60))) for _ in range(6000)]
good='<h2>O‘zbekiston — g‘oya, sun’iy</h2><p>Русский матн <strong>qalin</strong> <a href="https://t.me/x">havola</a></p><ul><li>bir</li></ul>'
urls=['javascript:alert(1)',' javascript:alert(1)','java\nscript:alert(1)','data:text/html,x','//evil.example','/\\evil.example','vbscript:x','uploads/../x.php','https://a b']
paths=['uploads/../../a.png','/etc/passwd','data/site.sqlite','uploads/.htaccess','media/a.png\n']
js="""
import {sanitizeHtml,safeUrl,safePath} from '../src/server/sanitize.js';
let s=''; process.stdin.on('data',d=>s+=d).on('end',()=>{const i=JSON.parse(s);process.stdout.write(JSON.stringify({html:i.html.map(sanitizeHtml),urls:i.urls.map(safeUrl),paths:i.paths.map(safePath),good:sanitizeHtml(i.good)}))});
"""
open('tests/_run.mjs','w').write(js)
t=subprocess.run(['node','tests/_run.mjs'],input=json.dumps({'html':BAD+fuzz,'urls':urls,'paths':paths,'good':good}),capture_output=True,text=True,timeout=300)
if t.returncode: print(t.stderr); sys.exit(1)
o=json.loads(t.stdout); fail=0
with sync_playwright() as p:
    br=p.chromium.launch(); pg=br.new_page()
    problems=pg.evaluate(r"""list=>{const tags=new Set('p br h2 h3 h4 strong b em i u s ul ol li blockquote a img figure figcaption table thead tbody tr th td hr'.split(' '));const out=[];
      for(const h of list){const d=document.implementation.createHTMLDocument('');const w=d.createElement('div');w.innerHTML=h;
        for(const e of w.querySelectorAll('*')){if(!tags.has(e.localName)||e.namespaceURI!=='http://www.w3.org/1999/xhtml')out.push('teg '+e.localName+' '+h);
          for(const a of e.attributes){const v=a.value;if(!['href','src','alt','rel'].includes(a.name))out.push('atribut '+a.name+' '+h);
            if(a.name==='href'&&!/^(https?:\/\/|mailto:|tel:|#|\/(?!\/)|media\/|uploads\/)/i.test(v))out.push('havola '+v);
            if(a.name==='src'&&(!/^(media|uploads)\//.test(v)||v.includes('..')))out.push('rasm '+v)}}}return out.slice(0,10)}""",o['html'])
    br.close()
for x in problems: print('XATO',x[:300]); fail+=1
for u,r in zip(urls,o['urls']):
    if r: print('XATO url o‘tdi:',repr(u)); fail+=1
for u,r in zip(paths,o['paths']):
    if r: print('XATO yo‘l o‘tdi:',repr(u)); fail+=1
if o['good']!=good.replace('<a href="https://t.me/x">','<a href="https://t.me/x" rel="noopener noreferrer">'): print('XATO toza matn o‘zgardi:',o['good']); fail+=1
import os; os.remove('tests/_run.mjs')
print(f'{fail} ta xato' if fail else f'Tozalagich: {len(BAD)} ta zararli va {len(fuzz)} ta tasodifiy namuna sinovdan o‘tdi')
sys.exit(1 if fail else 0)
