# Eski bosh sahifa bilan yangisining barcha matni, rasmi va havolalari bir xilligini solishtiradi
import sys, re, urllib.request
from html.parser import HTMLParser
class X(HTMLParser):
    def __init__(s,hide): super().__init__(); s.text=[]; s.media=[]; s.links=[]; s.skip=0; s.on=False; s.hide=hide; s.stack=[]
    def handle_starttag(s,t,a):
        a=dict(a)
        if t=='main': s.on=True
        if not s.on: return
        if t in ('span','div'):
            h=a.get('class','') .split()[:1]==[s.hide]; s.stack.append(h); s.skip+=h
        if t in ('style','script'): s.skip+=1
        for k in ('src','poster'):
            if a.get(k): s.media.append(a[k].split('/')[-1])
        if t=='a': s.links.append(a.get('href','').lstrip('/'))
        if a.get('alt'): s.media.append('alt:'+a['alt'])
    def handle_endtag(s,t):
        if t=='main': s.on=False
        if t in ('span','div') and s.on and s.stack: s.skip-=s.stack.pop()
        if t in ('style','script') and s.on: s.skip-=1
    def handle_data(s,d):
        if s.on and not s.skip and d.strip(): s.text.append(' '.join(d.split()))
def get(h,hide): x=X(hide); x.feed(h); return x
old=open('/home/claude/site/index.html',encoding='utf-8').read()
new=urllib.request.urlopen(sys.argv[1]).read().decode()
import difflib
ok=True
for lang,hide in (('UZ','e'),('EN','u')):
    a,b=get(old,hide),get(new,hide)
    for n in ('text','media','links'):
        x,y=getattr(a,n),getattr(b,n)
        if n=='text': x,y=' '.join(x).split(),' '.join(y).split()
        print(lang,n,len(x),len(y),'BIR XIL' if x==y else 'FARQ BOR'); ok&=x==y
        if x!=y: print('\n'.join(list(difflib.unified_diff(x,y,lineterm='',n=1))[:30]))
sys.exit(0 if ok else 1)
