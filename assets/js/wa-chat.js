/* Speakerfolio WhatsApp chat card (main site only, added by functions/_middleware.js). */
(function () {
  if (window.__sfwa || !document.body) return;
  window.__sfwa = 1;

  var PHONE = '8801789217791';              // 01789217791, Bangladesh
  var PHONE_LABEL = '+880 1789-217791';
  var TZ = 'Asia/Dhaka';
  var OPEN_HOUR = 9, CLOSE_HOUR = 23;       // online between 9:00 AM and 11:00 PM Bangladesh time
  var KEY = 'sfwa-closed';

  var WA = '<svg viewBox="0 0 32 32" aria-hidden="true"><path fill="currentColor" d="M16.04 3C8.86 3 3.03 8.82 3.03 16c0 2.3.6 4.54 1.75 6.52L3 29l6.65-1.74A12.97 12.97 0 0 0 16.04 29C23.2 29 29 23.18 29 16S23.2 3 16.04 3Zm0 23.7c-2.04 0-4.04-.55-5.78-1.59l-.41-.25-3.95 1.03 1.05-3.85-.27-.4A10.66 10.66 0 0 1 5.36 16c0-5.89 4.8-10.68 10.68-10.68 5.88 0 10.66 4.79 10.66 10.68 0 5.9-4.79 10.7-10.66 10.7Zm5.86-8c-.32-.16-1.9-.94-2.2-1.05-.29-.1-.5-.16-.72.16-.21.32-.82 1.04-1 1.26-.19.21-.37.24-.69.08-.32-.16-1.36-.5-2.59-1.6-.96-.85-1.6-1.9-1.79-2.22-.19-.32-.02-.5.14-.65.14-.15.32-.38.48-.56.16-.19.21-.32.32-.54.1-.21.05-.4-.03-.56-.08-.16-.72-1.74-.99-2.38-.26-.62-.52-.54-.72-.55h-.61c-.21 0-.56.08-.85.4-.29.32-1.12 1.1-1.12 2.67 0 1.57 1.15 3.1 1.31 3.3.16.22 2.26 3.45 5.47 4.84.77.33 1.36.53 1.83.68.77.24 1.47.21 2.02.13.62-.09 1.9-.78 2.17-1.53.27-.75.27-1.4.19-1.53-.08-.13-.29-.21-.61-.37Z"/></svg>';

  function bdHour() {
    try {
      var p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      var h = +p.find(function (x) { return x.type === 'hour'; }).value % 24;
      var m = +p.find(function (x) { return x.type === 'minute'; }).value;
      return h + m / 60;
    } catch (e) { return new Date().getUTCHours() + 6; }
  }
  function status() {
    var h = bdHour();
    return h >= OPEN_HOUR && h < CLOSE_HOUR
      ? { on: true, text: 'Online', sub: 'Typically replies within an hour' }
      : { on: false, text: 'Away', sub: 'Back at 9:00 AM Bangladesh time. Leave a message.' };
  }
  function now() {
    try { return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; }
  }

  var css = '' +
    '.sfwa,.sfwa *{box-sizing:border-box}' +
    '.sfwa{position:fixed;right:20px;bottom:20px;z-index:2147483000;font-family:"Plus Jakarta Sans",system-ui,-apple-system,"Segoe UI",sans-serif;color:#111b21;-webkit-font-smoothing:antialiased}' +
    '.sfwa-btn{position:relative;display:flex;align-items:center;justify-content:center;width:60px;height:60px;margin-left:auto;border:0;border-radius:50%;background:#25d366;color:#fff;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.25);transition:transform .2s}' +
    '.sfwa-btn:hover{transform:scale(1.06)}.sfwa-btn:focus-visible,.sfwa-send:focus-visible,.sfwa-x:focus-visible{outline:3px solid #0b0c0e;outline-offset:3px}' +
    '.sfwa-btn svg{width:32px;height:32px}' +
    '.sfwa-dot{position:absolute;top:3px;right:3px;width:14px;height:14px;border-radius:50%;border:2px solid #fff;background:#9aa4ab}.sfwa-dot.on{background:#0bd45b;box-shadow:0 0 0 0 rgba(37,211,102,.6);animation:sfwa-p 2s infinite}' +
    '@keyframes sfwa-p{70%{box-shadow:0 0 0 8px rgba(37,211,102,0)}100%{box-shadow:0 0 0 0 rgba(37,211,102,0)}}' +
    '.sfwa-card{width:340px;max-width:calc(100vw - 32px);margin-bottom:14px;border-radius:18px;overflow:hidden;background:#fff;box-shadow:0 22px 60px rgba(11,12,14,.28),0 2px 8px rgba(11,12,14,.12);transform-origin:bottom right;animation:sfwa-in .22s ease-out}' +
    '.sfwa-card[hidden]{display:none}@keyframes sfwa-in{from{opacity:0;transform:translateY(8px) scale(.97)}}' +
    '.sfwa-head{display:flex;align-items:center;gap:12px;padding:14px 14px 14px 16px;background:#075e54;color:#fff}' +
    '.sfwa-av{position:relative;flex:none;width:44px;height:44px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center}' +
    '.sfwa-av svg{width:24px;height:24px}.sfwa-av i{position:absolute;right:0;bottom:1px;width:12px;height:12px;border-radius:50%;border:2px solid #075e54;background:#9aa4ab}.sfwa-av i.on{background:#25d366}' +
    '.sfwa-t{flex:1;min-width:0}.sfwa-t b{display:block;font-size:16px;font-weight:700;line-height:1.2}.sfwa-t span{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:12.5px;color:rgba(255,255,255,.85)}' +
    '.sfwa-brand{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600;color:rgba(255,255,255,.8);white-space:nowrap}.sfwa-brand svg{width:14px;height:14px;color:#25d366}' +
    '.sfwa-x{flex:none;width:30px;height:30px;border:0;border-radius:50%;background:rgba(255,255,255,.14);color:#fff;font-size:18px;line-height:1;cursor:pointer}.sfwa-x:hover{background:rgba(255,255,255,.24)}' +
    '.sfwa-body{padding:18px 14px 14px;background:#efeae2 radial-gradient(rgba(11,12,14,.06) 1px,transparent 1.2px) 0 0/14px 14px}' +
    '.sfwa-msg{position:relative;max-width:88%;padding:9px 12px 20px;border-radius:0 10px 10px 10px;background:#fff;font-size:14px;line-height:1.45;box-shadow:0 1px 1px rgba(11,12,14,.12)}' +
    '.sfwa-msg:before{content:"";position:absolute;left:-7px;top:0;border:7px solid transparent;border-top-color:#fff;border-right-color:#fff;border-width:0 7px 9px 0}' +
    '.sfwa-msg small{position:absolute;right:10px;bottom:4px;font-size:11px;color:#667781}.sfwa-msg strong{display:block;margin-bottom:2px;font-size:12.5px;color:#075e54}' +
    '.sfwa-resp{margin-top:10px;font-size:12px;color:#54656f;text-align:center}' +
    '.sfwa-form{padding:12px 14px 14px;background:#fff}' +
    '.sfwa-in{display:block;width:100%;min-height:72px;max-height:140px;padding:11px 13px;border:1.5px solid #d1d7db;border-radius:12px;font:inherit;font-size:14px;line-height:1.45;color:#111b21;resize:vertical;outline:none}' +
    '.sfwa-in:focus{border-color:#25d366;box-shadow:0 0 0 3px rgba(37,211,102,.18)}.sfwa-in::placeholder{color:#8696a0}' +
    '.sfwa-send{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;margin-top:10px;padding:12px 16px;border:0;border-radius:12px;background:#25d366;color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer;transition:background .15s}' +
    '.sfwa-send:hover{background:#1ebe5b}.sfwa-send svg{width:20px;height:20px}' +
    '.sfwa-note{margin:8px 0 0;font-size:11.5px;color:#667781;text-align:center}' +
    '@media (max-width:480px){.sfwa{right:14px;bottom:14px}.sfwa-card{width:calc(100vw - 28px)}}' +
    '@media (prefers-reduced-motion:reduce){.sfwa-card,.sfwa-dot.on{animation:none}.sfwa-btn{transition:none}}' +
    '@media print{.sfwa{display:none}}';

  var st = document.createElement('style');
  st.textContent = css;
  document.head.appendChild(st);

  var logo = '<svg viewBox="0 0 100 98" aria-hidden="true"><path fill="#e31837" d="M16 0H84A16 16 0 0 1 100 16V66A16 16 0 0 1 84 82H0V16A16 16 0 0 1 16 0ZM0 82H18L0 98Z"/><path fill="#fff" d="M21.5 32h9v18h-9zM37.5 21h9v40h-9zM53.5 28h9v26h-9zM69.5 36h9v10h-9z"/></svg>';

  var w = document.createElement('div');
  w.className = 'sfwa';
  w.innerHTML =
    '<div class="sfwa-card" id="sfwa-card" role="dialog" aria-label="Chat with Speakerfolio on WhatsApp" hidden>' +
      '<div class="sfwa-head"><div class="sfwa-av">' + logo + '<i></i></div>' +
        '<div class="sfwa-t"><b>Speakerfolio</b><span data-s></span></div>' +
        '<div class="sfwa-brand">' + WA + 'WhatsApp</div>' +
        '<button type="button" class="sfwa-x" aria-label="Close chat">&times;</button></div>' +
      '<div class="sfwa-body"><div class="sfwa-msg"><strong>Speakerfolio</strong>Hi there 👋<br>Questions about your free or Premium speaker website? Send us a message.<small data-t></small></div>' +
        '<p class="sfwa-resp" data-r></p></div>' +
      '<form class="sfwa-form"><label for="sfwa-in" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Your message</label>' +
        '<textarea class="sfwa-in" id="sfwa-in" rows="3" maxlength="1000" placeholder="Write here, how can I help you?"></textarea>' +
        '<button type="submit" class="sfwa-send">' + WA + 'Send on WhatsApp</button>' +
        '<p class="sfwa-note">Opens WhatsApp to chat with ' + PHONE_LABEL + '</p></form>' +
    '</div>' +
    '<button type="button" class="sfwa-btn" aria-controls="sfwa-card" aria-expanded="false" aria-label="Chat with us on WhatsApp">' + WA + '<span class="sfwa-dot"></span></button>';
  document.body.appendChild(w);

  var card = w.querySelector('.sfwa-card'), btn = w.querySelector('.sfwa-btn'), input = w.querySelector('.sfwa-in');

  function paint() {
    var s = status();
    w.querySelector('[data-s]').textContent = s.text + (s.on ? ' now' : '');
    w.querySelector('[data-r]').textContent = s.sub;
    w.querySelector('.sfwa-av i').className = s.on ? 'on' : '';
    w.querySelector('.sfwa-dot').className = 'sfwa-dot' + (s.on ? ' on' : '');
  }
  function open(focus) {
    paint();
    w.querySelector('[data-t]').textContent = now();
    card.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    if (focus) input.focus();
  }
  function close() {
    card.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
  }

  btn.addEventListener('click', function () { card.hidden ? open(true) : close(); });
  w.querySelector('.sfwa-x').addEventListener('click', function () { close(); btn.focus(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !card.hidden) { close(); btn.focus(); } });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); w.querySelector('form').requestSubmit ? w.querySelector('form').requestSubmit() : w.querySelector('.sfwa-send').click(); }
  });
  w.querySelector('form').addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim() || 'Hi Speakerfolio, I have a question about my speaker website.';
    var link = 'https://wa.me/' + PHONE + '?text=' + encodeURIComponent(text + '\n\n(From ' + location.href.split('?')[0] + ')');
    try { if (window.gtag) gtag('event', 'whatsapp_click', { page_path: location.pathname }); } catch (x) {}
    window.open(link, '_blank', 'noopener');
  });

  paint();
  setInterval(paint, 60000);

  // Pinned open on larger screens until the visitor closes it; on phones only the button shows.
  var closed = false;
  try { closed = localStorage.getItem(KEY) === '1'; } catch (e) {}
  if (!closed && window.matchMedia && window.matchMedia('(min-width: 900px)').matches) {
    setTimeout(function () { open(false); }, 1500);
  }
})();
