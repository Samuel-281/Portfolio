import concurrent.futures as cf
from PIL import Image,ImageOps
from pathlib import Path
from io import BytesIO
import re,json,hashlib,urllib.request,urllib.parse
root='https://raw.githubusercontent.com/Samuel-281/Portfolio/main/'
def get(url):
 for i in range(2):
  try:
   with urllib.request.urlopen(url,timeout=28) as r: return r.read()
  except Exception:
   if i: raise
tree=json.loads(get('https://api.github.com/repos/Samuel-281/Portfolio/git/trees/main?recursive=1'))
sizes={x['path']:x.get('size',0) for x in tree['tree'] if x['type']=='blob'}
inputs=set()
hero=set()
for path in Path('original').glob('*.html'):
 src=path.read_text()
 inputs.update(re.findall(r'["\'](images/[^"\'<>\n]+?\.(?:jpe?g|png|webp))["\']',src,re.I))
 inputs.update(re.findall(r'["\'](https://images\.unsplash\.com/[^"\'<>\n]+)["\']',src))
 imgs=re.findall(r'<img\s+src="([^"]+)"',src)
 if imgs and path.stem not in ('index','game3'): hero.add(imgs[0])
out=Path('publish')
(out / "assets/portfolio").mkdir(parents=True,exist_ok=True)
def convert(url):
 if not url.startswith('https://') and sizes.get(url,0)<95_000: return None
 source=url if url.startswith('https://') else root+urllib.parse.quote(url)
 data=get(source)
 image=ImageOps.exif_transpose(Image.open(BytesIO(data)))
 if image.mode not in ('RGB','RGBA'): image=image.convert('RGBA' if 'transparency' in image.info else 'RGB')
 width=1280 if url in hero else 1440
 image.thumbnail((width,width),Image.Resampling.LANCZOS)
 b=BytesIO();image.save(b,'WEBP',quality=77 if url in hero else 82,method=6)
 result=b.getvalue()
 if len(result)>=len(data)*.90 and not url.startswith('https'): return None
 n='assets/portfolio/portfolio-image-'+hashlib.sha256(result).hexdigest()[:12]+'.webp'
 (out/n).write_bytes(result)
 return [url,n,len(data),len(result)]
with cf.ThreadPoolExecutor(max_workers=10) as ex:
 assets=[x for x in ex.map(convert,sorted(inputs)) if x]
Path('images.json').write_text(json.dumps(assets,ensure_ascii=False,indent=2))
print('hero',hero)
print('converted',len(assets),'sizes',sum(x[2] for x in assets),sum(x[3] for x in assets))
for x in assets: print(x)
