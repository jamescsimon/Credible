/* Credible page proxy as a Cloudflare Worker (free tier is plenty). Same behaviour as proxy/server.js, for hosting the game on
 * static hosting such as GitHub Pages, which cannot run a proxy itself.
 *
 * Deploy (dashboard, no tools needed):
 *   1. dash.cloudflare.com > Workers & Pages > Create > Create Worker > Deploy, then Edit code.
 *   2. Paste this whole file, Deploy.
 *   3. Worker > Settings > Variables: add  ALLOWED_ORIGINS = https://YOURNAME.github.io   (comma-separate more; see below).
 *   4. Put the worker address (https://something.workers.dev) in data/config.js as proxyUrl, commit, push.
 *
 * ALLOWED_ORIGINS limits who can use your proxy: requests must come from a page on one of these origins (or from a page the
 * proxy itself served, so clicks inside articles keep working). Without it ANYONE can use your Worker as a free proxy, and
 * Cloudflare may suspend it for abuse, so set it.
 *
 * Only http(s); cookies are never forwarded or stored; size is capped. Cloudflare's network already cannot reach private addresses.
 */
const MAX_BYTES = 12 * 1024 * 1024;
const DROP = new Set(['x-frame-options', 'content-security-policy', 'content-security-policy-report-only', 'content-encoding', 'content-length',
  'transfer-encoding', 'connection', 'keep-alive', 'set-cookie', 'strict-transport-security', 'cross-origin-opener-policy', 'cross-origin-embedder-policy',
  'cross-origin-resource-policy', 'permissions-policy', 'report-to', 'nel', 'alt-svc', 'location', 'content-disposition']);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const jsStr = s => JSON.stringify(s).replace(/</g, '\\u003c');

function page(code, msg, target) {
  // tell the game this address was visited, so Back and History stay right
  const told = /^https?:\/\//i.test(target || '') ? '<script>parent.postMessage({credible:\'loaded\',url:' + jsStr(target) + ',title:\'\'},\'*\')</script>' : '';
  return new Response('<!doctype html><meta charset="utf-8">' + told + '<body style="font:15px Tahoma,Arial,sans-serif;padding:24px;color:#222"><h2>This page couldn’t be loaded</h2><p>' +
    esc(msg) + '</p><p style="color:#666">' + esc(target || '') + '</p><p>Try the ↗ button to open it in a new browser tab.</p></body>',
    { status: code, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/* Also added to every page: hides cookie/consent banners, newsletter or notification pop-ups and
   sign-in prompts that can be closed. Paywalls and required sign-ins are the publisher's access control and are left alone. */
const BLOCK_POPUPS = String.raw`<style>#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,.qc-cmp2-container,#didomi-host,#truste-consent-track,.truste_overlay,.truste_box_overlay,[id^="sp_message_container"],#usercentrics-root,#cmpbox,#cmpbox2,.cmpboxBG,.fc-consent-root,.osano-cm-window,.cky-consent-container,.cky-overlay,#cookie-law-info-bar,#cookie-notice,#cmplz-cookiebanner-container,.cmplz-cookiebanner,.cc-window,#cookiescript_injected,#iubenda-cs-banner,#hs-eu-cookie-confirmation,#ez-cookie-dialog-wrapper,#gdpr-cookie-message,.pum-overlay,#credential_picker_container,#google_one_tap_iframe_container{display:none!important}</style><script>(function(){
var VENDOR='#onetrust-consent-sdk,#CybotCookiebotDialog,.qc-cmp2-container,#didomi-host,#truste-consent-track,[id^="sp_message_container"],#usercentrics-root,#cmpbox,.fc-consent-root';
var DIALOG='dialog,[role=dialog],[role=alertdialog],[aria-modal=true]';
var LIKELY=DIALOG+',[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=gdpr i],[class*=gdpr i],[class*=popup i],[class*=modal i],[class*=newsletter i],[class*=banner i],body>*,body>*>*';
var COOKIE=/\bcookies?\b|\bconsent\b|\bgdpr\b|your privacy|privacy (choices|preferences|settings)|do not sell/i;
var PROMO=/newsletter|sign up (for|to)\b|subscribe to our|join our (list|mailing)|(enable|turn on|allow) notifications/i;
var PAYWALL=/(continue|keep) reading|(sign ?in|sign ?up|log ?in|subscribe|register) to (read|view|continue|access)|already (a )?(subscriber|member)|subscribers?[- ]only|unlock (this|the) (article|story)|free (articles?|stories)/i;
var SIGNIN=/\b(sign|log) ?(in|up)\b|create (a |an )?(free )?account|register (now|for free)/i;
var CLOSER='[aria-label*=close i],[aria-label*=dismiss i],[class*=close i],[data-dismiss]';
var CLOSEWORD=/^(×|✕|x|close|dismiss|skip|no,? thanks|not now|maybe later|continue without.*)$/i;
function closable(el){
  if(el.querySelector(CLOSER))return true;
  return Array.prototype.some.call(el.querySelectorAll('button,a,[role=button]'),function(b){return CLOSEWORD.test((b.innerText||'').trim());});
}
var removed=false,waiting=false,clicked=0;
addEventListener('click',function(e){if(e.isTrusted)clicked=Date.now()},true);
function overlay(el){ // a large box over the page with its own close button, e.g. a full-screen advert
  var r=el.getBoundingClientRect();
  if(r.width*r.height<innerWidth*innerHeight*0.35||!closable(el))return false;
  if(Date.now()-clicked<3000)el.credibleWanted=true;   // the player opened it (a menu, an enlarged picture)
  return !el.credibleWanted;
}
function hide(el){el.style.setProperty('display','none','important');removed=true;}
function sweep(){
  waiting=false;
  if(!document.body)return;
  if(document.querySelector(VENDOR))removed=true;
  var els=document.querySelectorAll(LIKELY),blank=[],paywall=false;
  for(var i=0;i<els.length;i++){
    var el=els[i];
    if(/^(BODY|SCRIPT|STYLE|ARTICLE|MAIN|HEADER|NAV)$/.test(el.tagName))continue;
    var s=getComputedStyle(el);
    if(s.display==='none'||s.visibility==='hidden')continue;
    if(!(s.position==='fixed'||(s.position==='sticky'&&s.bottom==='0px')||el.matches(DIALOG)))continue;
    if(el.querySelector('article,main,h1,nav'))continue;   // that is the page itself, not a pop-up
    var text=(el.innerText||'').trim();
    if(!text){if(overlay(el))hide(el);else blank.push(el);continue;}
    if(PAYWALL.test(text)){paywall=true;continue;}
    if(text.length>6000||el.querySelectorAll('a').length>40)continue;
    if(COOKIE.test(text)||(PROMO.test(text)&&el.querySelector('input,button')))hide(el);
    else if(SIGNIN.test(text)){if(closable(el))hide(el);else paywall=true;}   // no way to close it: it is a wall
    else if(overlay(el))hide(el);
  }
  if(!removed||paywall)return;
  blank.forEach(function(el){ // the dimmed sheet left behind a pop-up
    var r=el.getBoundingClientRect();
    if(r.width>=innerWidth*0.9&&r.height>=innerHeight*0.9&&!el.querySelector('img,video,iframe,canvas,svg'))hide(el);
  });
  [document.documentElement,document.body].forEach(function(el){ // let the page scroll again
    var s=getComputedStyle(el);
    if(s.overflowY==='hidden'||s.overflowY==='clip')el.style.setProperty('overflow','auto','important');
    if(el===document.body&&s.position==='fixed')el.style.setProperty('position','static','important');
  });
}
function later(){if(!waiting){waiting=true;setTimeout(sweep,300);}}
new MutationObserver(later).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style','open']});
document.addEventListener('DOMContentLoaded',later);
addEventListener('load',function(){later();setTimeout(sweep,1500);setTimeout(sweep,4000);});
})();</script>`;

/* Runs inside every proxied HTML page: keeps clicks inside the proxy and tells the game the page's real address. */
function clientScript(proxyBase, realUrl) {
  return `<script>(function(){var P=${jsStr(proxyBase)},REAL=${jsStr(realUrl)};
var leaving=false;
function go(u){leaving=true; // tell the game about the click at once; this page then stays quiet
try{parent.postMessage({credible:'going',url:u},'*')}catch(e){}
location.href=P+'/?url='+encodeURIComponent(u);}
function abs(h){try{return new URL(h,REAL).href}catch(e){return null}}
document.addEventListener('click',function(e){
  var path=e.composedPath?e.composedPath():[e.target],a=null;
  for(var i=0;i<path.length;i++){var n=path[i];if(n&&n.matches&&n.matches('a[href],area[href]')){a=n;break;}}
  if(!a||e.defaultPrevented||e.button||a.hasAttribute('download'))return;
  var raw=a.getAttribute('href')||'';
  if(raw.charAt(0)==='#'){e.preventDefault();var id=decodeURIComponent(raw.slice(1)),t=id&&(document.getElementById(id)||document.getElementsByName(id)[0]);if(t)t.scrollIntoView();else if(!id)scrollTo(0,0);return;}
  var u=abs(raw);if(!u||!/^https?:/i.test(u))return;
  e.preventDefault();go(u);
},true);
document.addEventListener('submit',function(e){
  var f=e.target;if(!f||(f.method||'get').toLowerCase()!=='get')return;
  e.preventDefault();var q=new URLSearchParams(new FormData(f)).toString(),u=abs(f.getAttribute('action')||REAL);if(!u)return;
  go(u.split('#')[0].split('?')[0]+(q?'?'+q:''));
},true);
// Links opened by script ("open in new window") stay in this frame too. Only on a real click, so load-time pop-ups do nothing.
var clicked=0;addEventListener('click',function(e){if(e.isTrusted)clicked=Date.now()},true);
window.open=function(h){var u=h&&abs(String(h));if(u&&/^https?:/i.test(u)&&Date.now()-clicked<1000)go(u);return null;};
// Middle-click would ask for a new tab.
document.addEventListener('auxclick',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(a&&e.button===1){e.preventDefault();var u=abs(a.getAttribute('href'));if(u&&/^https?:/i.test(u))go(u);}},true);
function hello(){if(leaving)return;try{parent.postMessage({credible:'loaded',url:REAL,title:document.title||''},'*')}catch(e){}}
hello(); // at once, before any link can be clicked; again later for the title
document.addEventListener('DOMContentLoaded',hello);
addEventListener('load',hello);
})();</script>`;
}

function decode(buf, ct) {
  let cs = (/charset=([\w-]+)/i.exec(ct || '') || [])[1];
  if (!cs) cs = (/<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder('latin1').decode(buf.slice(0, 4096))) || [])[1];
  try { return new TextDecoder(cs || 'utf-8').decode(buf); } catch (e) { return new TextDecoder().decode(buf); }
}

function allowed(request, env, self) {
  const list = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean);
  if (!list.length) return true;
  const ref = request.headers.get('referer') || request.headers.get('origin') || '';
  let o = ''; try { o = new URL(ref).origin; } catch (e) { return false; }
  return o === self || list.indexOf(o) >= 0;
}

export default {
  async fetch(request, env) {
    const here = new URL(request.url), self = here.origin;
    if (here.searchParams.has('ping')) return new Response('ok', { headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' } });
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    if (!allowed(request, env, self)) return page(403, 'This proxy is not enabled for this website.', '');
    const target = here.searchParams.get('url');
    let url;
    try { url = new URL(target); if (!/^https?:$/.test(url.protocol)) throw 0; } catch (e) { return page(400, 'That is not a web address.', target); }
    if (!env.ALLOW_PRIVATE && /^(localhost|.*\.local|.*\.internal)$/i.test(url.hostname)) return page(403, 'That address is not allowed.', url.href);
    try {
      let res;
      for (let hop = 0; hop < 6; hop++) {
        res = await fetch(url.href, { redirect: 'manual', headers: {
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
          'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8', 'accept-language': 'en-US,en;q=0.9' } });
        const loc = res.headers.get('location');
        if (res.status >= 300 && res.status < 400 && loc) { url = new URL(loc, url); if (!/^https?:$/.test(url.protocol)) return page(502, 'Redirected to an unsupported address.', url.href); continue; }
        break;
      }
      if (res.status >= 300 && res.status < 400) return page(502, 'Too many redirects.', target);
      const ct = res.headers.get('content-type') || 'application/octet-stream';
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.length > MAX_BYTES) return page(413, 'That file is too large.', url.href);
      const headers = new Headers({ 'cache-control': 'no-store' });
      const isHtml = /^text\/html|application\/xhtml/i.test(ct);
      if (/^application\/pdf/i.test(ct)) return page(200, 'PDF files can’t be shown inside the game.', url.href);
      if (res.status >= 400 && (!isHtml || !new TextDecoder('latin1').decode(buf).trim()))
        return page(res.status, 'The site says this page is not available (error ' + res.status + '). Hmm suspicious...', url.href);
      if (isHtml) {
        let html = decode(buf, ct).replace(/<meta[^>]+http-equiv=["']?content-security-policy[^>]*>/gi, '').replace(/<base\b[^>]*>/gi, '');
        const inject = `<base href="${esc(url.href)}">` + clientScript(self, url.href) + BLOCK_POPUPS;
        html = /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, m => m + inject) : inject + html;
        headers.set('content-type', 'text/html; charset=utf-8');
        return new Response(html, { status: res.status, headers });
      }
      res.headers.forEach((v, k) => { if (!DROP.has(k.toLowerCase()) && k.toLowerCase() !== 'cache-control') headers.set(k, v); });
      return new Response(buf, { status: res.status, headers });
    } catch (e) {
      return page(502, 'The site could not be reached.', target);
    }
  }
};
