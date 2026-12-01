import { DEFAULT_DISH_EMOJI, EMOJI_RULES } from './offline-menu';

/*
 * Static offline viewer for the hybrid "QR sin internet".
 * Served by the Worker at /o/ without any database lookup. The menu arrives in
 * location.hash (never sent over the network). A service worker keeps these
 * three files cached so later scans open with no connectivity at all.
 * CSP forbids inline scripts, so the script and service worker are separate.
 */

export const OFFLINE_VIEWER_VERSION = 'o1';

export const offlineViewerHtml = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#244130">
<meta name="robots" content="noindex">
<title>Carta</title>
<link rel="manifest" href="/o/manifest.webmanifest">
<style>
:root{--bg:#f7f7f5;--surface:#fff;--text:#202520;--accent:#315b42;--action:#244130;--on-action:#fff;color-scheme:light}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--text);font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%;min-height:100vh}
.hero{position:relative;overflow:hidden;padding:calc(28px + env(safe-area-inset-top)) 20px 64px;color:var(--on-action);background:linear-gradient(135deg,var(--action),var(--accent))}
.hero:before,.hero:after{content:"";position:absolute;border-radius:50%;background:rgba(255,255,255,.10)}
.hero:before{width:240px;height:240px;right:-70px;top:-90px}
.hero:after{width:150px;height:150px;left:-50px;bottom:-80px}
.hero>*{position:relative}
.brand{display:flex;align-items:center;gap:14px}
.mono{flex:none;width:64px;height:64px;border-radius:20px;display:grid;place-items:center;background:var(--surface);color:var(--action);font:800 26px/1 Georgia,"Times New Roman",serif;box-shadow:0 10px 24px rgba(0,0,0,.18)}
h1{font:800 clamp(24px,7vw,34px)/1.1 Georgia,"Times New Roman",serif;letter-spacing:-.01em}
.tag{margin-top:6px;opacity:.9}
.badge{display:inline-flex;align-items:center;gap:6px;margin-top:16px;padding:6px 12px;border-radius:99px;background:rgba(255,255,255,.18);font-size:13px;font-weight:600;backdrop-filter:blur(4px)}
main{max-width:760px;margin:-40px auto 0;padding:0 14px calc(32px + env(safe-area-inset-bottom));position:relative}
.search{display:flex;align-items:center;gap:10px;background:var(--surface);border-radius:18px;padding:14px 16px;box-shadow:0 12px 30px rgba(0,0,0,.10)}
.search input{flex:1;border:0;outline:0;background:transparent;color:inherit;font:inherit;min-width:0}
.chips{position:sticky;top:0;z-index:5;display:flex;gap:8px;overflow-x:auto;padding:14px 2px;margin:0 -2px;background:var(--bg);scrollbar-width:none}
.chips::-webkit-scrollbar{display:none}
.chip{flex:none;border:0;border-radius:99px;padding:9px 14px;font-family:inherit;font-weight:600;font-size:14px;line-height:1;background:var(--surface);color:var(--text);box-shadow:0 2px 8px rgba(0,0,0,.06);cursor:pointer}
.chip.on{background:var(--action);color:var(--on-action)}
section{margin-top:18px;scroll-margin-top:64px}
h2{display:flex;align-items:center;gap:10px;font:800 20px/1.2 Georgia,"Times New Roman",serif;margin:6px 4px 12px}
h2 span{font-size:26px}
.dish{display:flex;gap:14px;align-items:center;background:var(--surface);border-radius:20px;padding:14px;margin-bottom:10px;box-shadow:0 2px 10px rgba(0,0,0,.05);animation:in .35s ease both}
.pic{flex:none;width:68px;height:68px;border-radius:18px;display:grid;place-items:center;font-size:36px;background:color-mix(in srgb,var(--accent) 16%,var(--surface))}
.info{flex:1;min-width:0}
.info strong{display:block;font-size:17px;line-height:1.25}
.info p{margin-top:3px;font-size:14px;opacity:.72}
.price{flex:none;align-self:flex-start;padding:7px 11px;border-radius:12px;background:var(--action);color:var(--on-action);font-weight:800;font-size:15px;white-space:nowrap}
.empty,.error{text-align:center;padding:48px 20px;opacity:.75}
.error .pic{margin:0 auto 14px}
.contact{display:grid;gap:10px;margin-top:26px}
.contact a,.contact div{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:18px;background:var(--surface);color:inherit;text-decoration:none;font-weight:600;box-shadow:0 2px 10px rgba(0,0,0,.05)}
.contact span{font-size:22px}
footer{margin-top:24px;text-align:center;font-size:12px;opacity:.6}
@keyframes in{from{opacity:0;transform:translateY(6px)}}
@media (prefers-reduced-motion:reduce){.dish{animation:none}}
</style>
</head>
<body>
<header class="hero" id="hero">
<div class="brand"><div class="mono" id="mono">🍽️</div><div><h1 id="name">Carta</h1><p class="tag" id="tag"></p></div></div>
<span class="badge" id="badge">⚡ Carta guardada dentro del QR</span>
</header>
<main id="main"><p class="empty">Cargando carta…</p></main>
<script src="/o/app.js?${OFFLINE_VIEWER_VERSION}" defer></script>
</body>
</html>`;

export const offlineViewerScript = `(function(){
'use strict';
var RULES=${JSON.stringify(EMOJI_RULES)}.map(function(r){return [new RegExp('\\\\b(?:'+r[0]+')'),r[1]]});
var DEFAULT=${JSON.stringify(DEFAULT_DISH_EMOJI)};
function plain(t){return String(t).normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase()}
function emoji(){for(var i=0;i<arguments.length;i++){var v=plain(arguments[i]);for(var j=0;j<RULES.length;j++)if(RULES[j][0].test(v))return RULES[j][1]}return DEFAULT}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function money(c){return '$'+(c/100).toFixed(2)}
function lum(hex){var v=[0,2,4].map(function(i){var x=parseInt(hex.substr(i,2),16)/255;return x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4)});return v[0]*.2126+v[1]*.7152+v[2]*.0722}
function fail(msg){var m=document.getElementById('main');m.textContent='';var b=el('div','error');b.appendChild(el('div','pic','📷'));b.appendChild(el('p',null,msg));m.appendChild(b);document.getElementById('badge').textContent='QR Menu'}
function b64(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var bin=atob(s),out=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out}
function inflate(bytes){
 if(typeof DecompressionStream==='undefined')return Promise.reject(new Error('old'));
 var stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
 return new Response(stream).text();
}
function render(d){
 if(!Array.isArray(d)||d[0]!==1)throw new Error('format');
 var name=d[1],tag=d[2],colors=d[3],contact=d[4]||[],cats=d[5]||[];
 var keys=['bg','surface','text','accent','action'],root=document.documentElement.style;
 if(/^[0-9a-f]{30}$/.test(colors)){for(var k=0;k<5;k++)root.setProperty('--'+keys[k],'#'+colors.substr(k*6,6));
  var a=colors.substr(24,6);root.setProperty('--on-action',(1.05/(lum(a)+.05))>=((lum(a)+.05)/.05)?'#fff':'#000');
  document.querySelector('meta[name=theme-color]').setAttribute('content','#'+a)}
 document.title=name+' · Carta';
 document.getElementById('name').textContent=name;
 document.getElementById('tag').textContent=tag||'';
 var initials=name.split(/\\s+/).filter(Boolean).slice(0,2).map(function(w){return w.charAt(0)}).join('').toUpperCase();
 document.getElementById('mono').textContent=initials||'🍽️';
 var main=document.getElementById('main');main.textContent='';
 var search=el('label','search');search.appendChild(el('span',null,'🔎'));
 var input=el('input');input.type='search';input.placeholder='Buscar en la carta';input.setAttribute('aria-label','Buscar en la carta');search.appendChild(input);main.appendChild(search);
 var chips=el('nav','chips');chips.setAttribute('aria-label','Categorías');main.appendChild(chips);
 var list=el('div');main.appendChild(list);
 var rows=[];
 cats.forEach(function(c,ci){
  var sec=el('section');sec.id='c'+ci;
  var h=el('h2');h.appendChild(el('span',null,emoji.apply(null,[c[0]].concat(c[1].map(function(x){return x[0]})))));h.appendChild(document.createTextNode(c[0]));sec.appendChild(h);
  c[1].forEach(function(x){
   var card=el('article','dish');card.appendChild(el('div','pic',emoji(x[0],c[0])));
   var info=el('div','info');info.appendChild(el('strong',null,x[0]));if(x[2])info.appendChild(el('p',null,x[2]));card.appendChild(info);
   card.appendChild(el('span','price',money(x[1])));sec.appendChild(card);rows.push([card,plain(x[0]+' '+(x[2]||'')),sec]);
  });
  list.appendChild(sec);
  var chip=el('button','chip',c[0]);chip.type='button';chip.onclick=function(){input.value='';filter();sec.scrollIntoView({behavior:'smooth'});[].forEach.call(chips.children,function(n){n.classList.toggle('on',n===chip)})};chips.appendChild(chip);
 });
 var empty=el('p','empty','No encontramos ese plato.');empty.hidden=true;list.appendChild(empty);
 function filter(){var q=plain(input.value.trim()),shown=0;rows.forEach(function(r){var ok=!q||r[1].indexOf(q)>=0;r[0].hidden=!ok;if(ok)shown++});[].forEach.call(list.querySelectorAll('section'),function(s){s.hidden=!!q&&!s.querySelector('.dish:not([hidden])')});empty.hidden=shown>0}
 input.oninput=filter;
 var box=el('div','contact');
 if(contact[0]){var w=el('a');w.href='https://wa.me/'+contact[0].replace(/\\D/g,'');w.rel='noopener';w.appendChild(el('span',null,'💬'));w.appendChild(document.createTextNode('WhatsApp '+contact[0]));box.appendChild(w)}
 if(contact[1]){var t=el('a');t.href='tel:'+contact[1];t.appendChild(el('span',null,'📞'));t.appendChild(document.createTextNode('Llamar '+contact[1]));box.appendChild(t)}
 if(contact[2]){var p=el('div');p.appendChild(el('span',null,'📍'));p.appendChild(document.createTextNode(contact[2]));box.appendChild(p)}
 if(box.children.length)main.appendChild(box);
 main.appendChild(el('footer',null,'Precios en USD · Esta carta viaja dentro del código QR'));
}
var hash=location.hash.slice(1);
if(hash.charAt(0)!=='1'||hash.length<8){fail('Escanea el código QR de la mesa para ver la carta.')}
else{
 var bytes;try{bytes=b64(hash.slice(1))}catch(e){fail('El código QR está incompleto. Vuelve a escanearlo.')}
 if(bytes)inflate(bytes).then(function(t){render(JSON.parse(t))}).catch(function(e){fail(e&&e.message==='old'?'Actualiza tu navegador para ver esta carta.':'No pudimos leer este código QR. Vuelve a escanearlo.')});
}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('/o/sw.js',{scope:'/o/'}).then(function(){return navigator.serviceWorker.ready}).then(function(){var b=document.getElementById('badge');if(b&&hash)b.textContent='✓ Disponible sin internet'}).catch(function(){});
}
})();`;

export const offlineServiceWorker = `'use strict';
var CACHE='qr-offline-${OFFLINE_VIEWER_VERSION}';
var FILES=['/o/','/o/app.js?${OFFLINE_VIEWER_VERSION}','/o/manifest.webmanifest'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(FILES)}).then(function(){return self.skipWaiting()}))});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(keys){return Promise.all(keys.filter(function(k){return k.indexOf('qr-offline-')===0&&k!==CACHE}).map(function(k){return caches.delete(k)}))}).then(function(){return self.clients.claim()}))});
self.addEventListener('fetch',function(e){
 var url=new URL(e.request.url);
 if(e.request.method!=='GET'||url.origin!==location.origin||url.pathname.indexOf('/o/')!==0)return;
 var key=e.request.mode==='navigate'?'/o/':url.pathname+url.search;
 e.respondWith(caches.open(CACHE).then(function(c){return c.match(key).then(function(hit){
  var net=fetch(e.request).then(function(r){if(r.ok&&FILES.indexOf(key)>=0)c.put(key,r.clone());return r});
  if(hit){net.catch(function(){});return hit}
  return net;
 })}));
});`;

export const offlineManifest = JSON.stringify({
  name: 'Carta sin internet',
  short_name: 'Carta',
  start_url: '/o/',
  scope: '/o/',
  display: 'standalone',
  background_color: '#f7f7f5',
  theme_color: '#244130',
  icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
});

/** Serve the viewer. Returns null for other paths. No database access. */
export function offlineViewerResponse(pathname: string): Response | null {
  const send = (body: string, type: string, cache: string) =>
    new Response(body, { headers: { 'Content-Type': type, 'Cache-Control': cache, 'X-Robots-Tag': 'noindex' } });
  if (pathname === '/o') return new Response(null, { status: 308, headers: { Location: '/o/' } });
  if (pathname === '/o/' || pathname === '/o/index.html') return send(offlineViewerHtml, 'text/html; charset=utf-8', 'public, max-age=300');
  if (pathname === '/o/app.js') return send(offlineViewerScript, 'text/javascript; charset=utf-8', 'public, max-age=86400');
  if (pathname === '/o/sw.js') return send(offlineServiceWorker, 'text/javascript; charset=utf-8', 'no-cache');
  if (pathname === '/o/manifest.webmanifest') return send(offlineManifest, 'application/manifest+json', 'public, max-age=86400');
  return null;
}
