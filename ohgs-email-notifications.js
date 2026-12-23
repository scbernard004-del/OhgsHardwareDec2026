(function () {
  'use strict';
  const endpoint = '/api/notify', sentClicks = new Map();
  function requestId() { return window.crypto?.randomUUID ? window.crypto.randomUUID() : 'ohgs-' + Date.now() + '-' + Math.random().toString(36).slice(2); }
  function pageName() { return window.location.pathname || '/'; }
  function label(el) { return (el?.getAttribute('data-product') || el?.textContent || '').trim().replace(/\s+/g,' ').slice(0,220); }
  function productFor(el) {
    const article = el.closest('article,.flyer-context,.product-detail,.video-card');
    return el.getAttribute('data-product') || article?.querySelector('h3,h2,h1')?.textContent?.trim().slice(0,220) || document.querySelector('h1')?.textContent?.trim().slice(0,220) || document.title;
  }
  async function notify(payload) {
    if (!/^https?:$/.test(window.location.protocol)) return false;
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timeout = controller ? setTimeout(() => controller.abort(), 20000) : null;
    try {
      const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,signal:controller?.signal,body:JSON.stringify(Object.assign({page:pageName(),requestId:requestId()},payload))});
      const result = await response.json().catch(() => ({}));
      return response.ok && result.ok === true;
    } catch { return false; }
    finally { if (timeout) clearTimeout(timeout); }
  }
  function prefillWhatsApp(form, data, sw) {
    const fallback = form.querySelector('.contact-whatsapp-fallback');
    if (!fallback) return;
    const message = (sw ? 'Habari OHGS, naomba taarifa kuhusu bidhaa.\n' : 'Hello OHGS, I would like to ask about a product.\n') + (sw ? 'Jina: ' : 'Name: ') + data.name + '\n' + (sw ? 'Simu: ' : 'Phone: ') + data.phone + '\n' + data.message;
    fallback.href = 'https://wa.me/255689528193?text=' + encodeURIComponent(message);
  }
  document.addEventListener('submit', async function (event) {
    const form = event.target;
    if (!form?.matches('form.contact-form')) return;
    event.preventDefault();
    if (form.dataset.sending === 'true') return;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const fields = new FormData(form), get = key => String(fields.get(key) || '').trim();
    if (get('website')) return;
    const details = {name:get('name'),phone:get('phone'),email:get('email'),message:get('message'),website:get('website'),product:form.getAttribute('data-product') || 'Product request'};
    const button = form.querySelector('button[type="submit"]'), span = button?.querySelector('span');
    const original = span?.textContent;
    const sw = document.documentElement.lang === 'sw';
    form.dataset.sending = 'true';
    form.dataset.notifyRequestId ||= requestId();
    if (button) { button.disabled = true; button.classList.add('is-sending'); button.setAttribute('aria-busy','true'); }
    if (span) span.textContent = sw ? 'Inatuma…' : 'Sending…';
    prefillWhatsApp(form,details,sw);
    const sent = await notify(Object.assign({eventType:'form_submission',requestId:form.dataset.notifyRequestId},details));
    let status = form.querySelector('.ohgs-form-status');
    if (!status) { status = document.createElement('p'); status.className = 'ohgs-form-status'; status.setAttribute('role','status'); status.setAttribute('aria-live','polite'); form.appendChild(status); }
    status.classList.toggle('is-error',!sent);
    status.textContent = sent ? (sw ? 'Asante. Ombi lako limetumwa OHGS.' : 'Thank you. Your product request has been sent to OHGS.') : (sw ? 'Ombi halijathibitishwa. Tafadhali endelea kupitia WhatsApp au piga simu OHGS.' : 'Your request has not been confirmed. Please continue on WhatsApp or call OHGS.');
    if (sent) { form.reset(); delete form.dataset.notifyRequestId; }
    delete form.dataset.sending;
    if (button) { button.disabled = false; button.classList.remove('is-sending'); button.removeAttribute('aria-busy'); }
    if (span) span.textContent = span.getAttribute(document.documentElement.lang === 'sw' ? 'data-sw' : 'data-en') || original;
  }, true);
  document.addEventListener('click', function (event) {
    const link = event.target?.closest?.('a[href]');
    if (!link) return;
    const href = link.getAttribute('href') || '';
    let type;
    if (/^https:\/\/(?:wa\.me\/255689528193|api\.whatsapp\.com\/send\?)/i.test(href)) type = 'whatsapp_click';
    else if (/^tel:/i.test(href) && href.replace(/\D/g,'') === '255689528193') type = 'phone_click';
    else return;
    const product = productFor(link), key = type + '|' + product, now = Date.now();
    let last = sentClicks.get(key) || 0;
    try { last = Math.max(last,Number(sessionStorage.getItem('ohgs-notify:' + key)) || 0); } catch {}
    if (now - last < 60000) return;
    sentClicks.set(key,now);
    try { sessionStorage.setItem('ohgs-notify:' + key,String(now)); } catch {}
    // Contact navigation remains immediate; the click is not a completed order.
    notify({eventType:type,product,message:'Selected contact action: ' + label(link)});
  }, true);
})();
