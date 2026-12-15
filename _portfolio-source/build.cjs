const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {gzipSync} = require('node:zlib');
const assert = require('node:assert/strict');
const React = require('react');
const { renderToString } = require('react-dom/server');
const { buildSync, transformSync } = require('esbuild');
const { JSDOM, VirtualConsole } = require('jsdom');
const manifests = JSON.parse(fs.readFileSync('images.json','utf8'));
const pages = ['index','game1','game2','game3','project1','project2','project3'];
const optimized = Object.fromEntries(manifests.map(([x,y])=>[x,y]));
const originals = Object.fromEntries(manifests.map(([x,y])=>[y,x]));
const out = 'publish/';
fs.mkdirSync(out+"assets/portfolio",{recursive:true});
const digest = s => createHash('sha256').update(s).digest('hex').slice(0,12);
const save = (stem,ext,text) => {
  const n = 'assets/portfolio/'+stem+'-'+digest(text)+'.'+ext;
  fs.writeFileSync(out+n,text);
  return n;
};
const input = {};
const raw = {};
const roots = {};
const rendered = {};
const code = s => transformSync(s,{loader:'jsx',target:'es2020'}).code;
const render = (s,root) => new Function('React','renderToString',code(s)+'\nreturn renderToString(React.createElement('+root+'));')(React,renderToString);
for(const page of pages) {
  const html = fs.readFileSync('original/'+page+'.html','utf8');
  const jsx = html.match(/<script type="text\/babel">([\s\S]*?)<\/script>/)[1];
  const split = jsx.indexOf('const root = ReactDOM.createRoot');
  assert(split>0,page);
  roots[page] = jsx.match(/root\.render\(<(\w+)\s*\/>\)/)[1];
  raw[page] = jsx.slice(0,split);
  let s = raw[page];
  const hero = page!=='index' && page!=='game3' ? [...s.matchAll(/<img\s+src="([^"]+)"/g)][0]?.[1] : null;
  s = s.replace(/<img\b/g, '<img loading="lazy" decoding="async"');
  if(hero) {
    const marker = '<img loading="lazy" decoding="async" src="'+hero+'"';
    assert(s.includes(marker),page+': hero');
    s=s.replace(marker,'<img decoding="async" fetchpriority="high" src="'+hero+'"');
  }
  s=s.replace(/<iframe\b/g,'<iframe loading="lazy"');
  s=s.replace(/loading="lazy" decoding="async"(\s+src=\{lightboxImg\})/g,'decoding="async"$1');
  for(const [orig,replacement] of Object.entries(optimized)) s=s.split('"'+orig+'"').join('"'+replacement+'"');
  if(s.includes('setLightboxImg(src)')) {
    const urls=Object.fromEntries(Object.entries(originals).filter(([key])=>s.includes('"'+key+'"')));
    s='const zoomOriginals = '+JSON.stringify(urls)+';\n'+s.replaceAll('setLightboxImg(src)','setLightboxImg(zoomOriginals[src] || src)');
  }
  s=s.replaceAll("addEventListener('scroll', handleScroll)","addEventListener('scroll', handleScroll, { passive: true })");
  s=s.replaceAll("setScrollProgress(total / height)","setScrollProgress(height > 0 ? total / height : 0)");
  input[page]=s;
  rendered[page]=render(s,roots[page]);
}
fs.writeFileSync('css-scan.jsx',Object.values(input).join('\n'));
fs.writeFileSync('tailwind.css','@tailwind base;\n@tailwind components;\n@tailwind utilities;\n');
execFileSync('./node_modules/.bin/tailwindcss',['--input','tailwind.css','--content','css-scan.jsx','--output','portfolio.css','--minify'],{stdio:'inherit'});
const css = save('portfolio-style','css',fs.readFileSync('portfolio.css'));
const runtimeData = buildSync({
  stdin:{contents:"export {default as React} from 'react'; export {hydrateRoot} from 'react-dom/client';",resolveDir:process.cwd()},
  bundle:true, format:'iife', globalName:'PortfolioRuntime', minify:true, write:false,
  define:{'process.env.NODE_ENV':'"production"'}
}).outputFiles[0].text;
const runtime = save('portfolio-runtime','js',runtimeData);
const font = fs.readFileSync('node_modules/@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff2').toString('base64');
const license = fs.readFileSync('node_modules/@fontsource/press-start-2p/LICENSE','utf8').replaceAll('--','—');
let files = [css,runtime];
for(const p of pages) {
  const source = fs.readFileSync('original/'+p+'.html','utf8');
  const title = source.match(/<title>(.*?)<\/title>/)[1];
  const oldcss = source.match(/<style>([\s\S]*?)<\/style>/)[1].trim();
  const fontCss = p==='game1' ? '@font-face{font-family:"Press Start 2P";font-style:normal;font-weight:400;font-display:swap;src:url(data:font/woff2;base64,'+font+') format("woff2")}\n' : '';
  let scripts = '';
  if (p!=='game3') {
    const js = transformSync('(()=>{const {React,hydrateRoot} = PortfolioRuntime;'+ input[p] +'\nhydrateRoot(document.getElementById("root"), <'+roots[p]+' />);})();',{loader:'jsx',minify:true,target:'es2020'}).code;
    const app=save('portfolio-'+p,'js',js);
    files.push(app);
    scripts='<script defer src="'+runtime+'"></script>\n<script defer src="'+app+'"></script>\n';
  }
  const body = source.match(/<body[^>]*>/)[0];
  const licenseComment = p==='game1' ? '<!-- Embedded Press Start 2P font license:\n'+license+'\n-->\n' : '';
  const html='<!doctype html>\n<!-- Generated by _portfolio-source/build.cjs; edit the matching source page there. -->\n<html lang="zh-CN">\n<head>\n<meta charset="UTF-8">\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n<title>'+title+'</title>\n'+licenseComment+'<link rel="stylesheet" href="'+css+'">\n<style>\n'+fontCss+oldcss+'\n</style>\n'+scripts+'</head>\n'+body+'\n<div id="root">'+rendered[p]+'</div>\n</body>\n</html>\n';
  fs.writeFileSync(out+p+'.html',html);
  const before=new JSDOM(render(raw[p],roots[p])).window.document;
  const after=new JSDOM(html).window.document;
  assert.equal(after.querySelector('#root').textContent.trim(),before.body.textContent.trim(),p+' text');
  assert.deepEqual([...after.querySelectorAll('a')].map(x=>x.getAttribute('href')),[...before.querySelectorAll('a')].map(x=>x.getAttribute('href')),p+' links');
  assert.equal(after.querySelectorAll('script[src^="http"], link[href^="http"]').length,0);
  for(const f of after.querySelectorAll('iframe'))assert.equal(f.loading||f.getAttribute('loading'),'lazy');
  for(const f of after.querySelectorAll('img[src^="assets/portfolio/portfolio-image-"]'))assert(fs.existsSync(out+f.getAttribute('src')));
  console.log(p, 'initial HTML gzip:',gzipSync(html).length,'bytes', 'images:', after.images.length);
}
fs.writeFileSync('build-output.json',JSON.stringify([...pages.map(x=>x+'.html'),...files,...manifests.map(x=>x[1])]));
