const nodemailer = require('nodemailer');
const RELEASE = 'v51-notification-fix';
const recent = new Map();
const buckets = new Map();
const TTL = 60_000;
const MAX_KEYS = 2000;
const eventNames = {
  form_submission: 'Product request submitted',
  whatsapp_click: 'WhatsApp enquiry started',
  phone_click: 'Call button selected',
  contact_click: 'Contact enquiry started'
};
function clean(value, max = 250) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function messageText(value) { return String(value ?? '').replace(/\u0000/g, '').trim().slice(0, 2000); }
function validEmail(value) { return /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(value); }
function html(value) { return String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function configured() {
  return ['SMTP_HOST','SMTP_USER','SMTP_PASS','NOTIFY_TO_EMAIL'].every(k => process.env[k] && !/^(?:YOUR_|CHANGE_ME|<)/i.test(process.env[k])) && validEmail(process.env.NOTIFY_TO_EMAIL);
}
function pagePath(value) {
  try { const url = new URL(String(value || '/'), 'https://ohgs.co.tz'); return url.origin === 'https://ohgs.co.tz' ? url.pathname.slice(0, 250) : '/'; } catch { return '/'; }
}
function prune(map, now) {
  for (const [key, value] of map) if (value.until <= now) map.delete(key);
  while (map.size >= MAX_KEYS) map.delete(map.keys().next().value);
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-OHGS-Release', RELEASE);
  if (req.method === 'GET') return res.status(200).json({ok:true,release:RELEASE,channels:{email:{configured:configured(),deliveryVerified:false},sms:{configured:false},whatsapp:{configured:false}}});
  if (req.method === 'OPTIONS') { res.setHeader('Allow', 'GET, POST, OPTIONS'); return res.status(204).end(); }
  if (req.method !== 'POST') return res.status(405).json({ok:false,error:'Method not allowed'});
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return res.status(415).json({ok:false,error:'JSON is required'});
  const origin = req.headers.origin;
  if (origin) {
    try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ok:false,error:'Origin not allowed'}); }
    catch { return res.status(403).json({ok:false,error:'Invalid origin'}); }
  }
  let body;
  try {
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {});
    if (Number(req.headers['content-length'] || 0) > 12_000 || Buffer.byteLength(raw) > 12_000) return res.status(413).json({ok:false,error:'Request too large'});
    body = JSON.parse(raw);
  } catch { return res.status(400).json({ok:false,error:'Invalid JSON'}); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ok:false,error:'Invalid request'});
  if (clean(body.website)) return res.status(200).json({ok:true});
  let type = clean(body.eventType, 40);
  if (type === 'order_click') type = /whatsapp/i.test(body.action || '') ? 'whatsapp_click' : 'contact_click';
  if (!eventNames[type]) return res.status(400).json({ok:false,error:'Unknown event'});
  const name = clean(body.name, 150), phone = clean(body.phone, 80), email = clean(body.email, 150);
  const product = clean(body.product, 220), message = messageText(body.message), page = pagePath(body.page);
  if (type === 'form_submission' && (name.length < 2 || phone.replace(/\D/g, '').length < 9 || phone.replace(/\D/g, '').length > 15 || message.length < 5)) return res.status(400).json({ok:false,error:'Please complete the required fields'});
  if (email && !validEmail(email)) return res.status(400).json({ok:false,error:'Invalid email'});
  if (!configured()) return res.status(503).json({ok:false,code:'EMAIL_SETUP_REQUIRED',error:'Please contact OHGS on WhatsApp or by phone'});
  const port = Number(process.env.SMTP_PORT || 587);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return res.status(503).json({ok:false,code:'EMAIL_SETUP_REQUIRED',error:'Email service unavailable'});
  const now = Date.now(); prune(recent, now); prune(buckets, now);
  const client = clean(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown', 160).split(',')[0];
  const bucket = buckets.get(client) || {count:0,until:now + TTL};
  const requestId = /^[\w-]{8,100}$/.test(body.requestId || '') ? body.requestId : '';
  const key = requestId ? client + '|' + requestId : client + '|' + type + '|' + page + '|' + product;
  let record = recent.get(key);
  if (!record) {
    if (bucket.count >= 12) { res.setHeader('Retry-After', '60'); return res.status(429).json({ok:false,error:'Please wait before trying again'}); }
    bucket.count++; buckets.set(client, bucket);
    const time = new Date().toLocaleString('en-GB', {timeZone:'Africa/Dar_es_Salaam'});
    const note = type === 'form_submission' ? 'This is a product enquiry. No payment or purchase is confirmed.' : 'This records a contact-button click. It does not confirm a completed call, sent WhatsApp message or purchase.';
    const rows = [['Time (Tanzania)',time],['Activity',eventNames[type]],['Product',product || '-'],['Page',page],['Name',name || '-'],['Phone',phone || '-'],['Customer email',email || '-'],['Message',message || '-']];
    record = {until:now + TTL};
    // Best-effort per-instance deduplication; no automatic delivery retries.
    record.promise = (async () => {
      const transport = nodemailer.createTransport({host:process.env.SMTP_HOST,port,secure:port === 465,connectionTimeout:5000,greetingTimeout:5000,socketTimeout:8000,auth:{user:process.env.SMTP_USER,pass:process.env.SMTP_PASS}});
      const info = await transport.sendMail({
        from:{name:'OHGS Website',address:process.env.SMTP_FROM || process.env.SMTP_USER},
        to:process.env.NOTIFY_TO_EMAIL,
        replyTo:email || undefined,
        subject:clean('[OHGS] ' + eventNames[type] + (product ? ' — ' + product : ''), 220),
        text:rows.map(([k,v]) => k + ': ' + v).join('\n') + '\n\n' + note,
        html:'<div style="font-family:Arial,sans-serif;line-height:1.6;color:#10283e"><h2>OHGS website activity</h2><table>' + rows.map(([k,v]) => '<tr><th style="text-align:left;vertical-align:top;padding:8px">' + html(k) + '</th><td style="padding:8px">' + html(v).replace(/\n/g,'<br>') + '</td></tr>').join('') + '</table><p>' + html(note) + '</p></div>'
      });
      if (!Array.isArray(info?.accepted) || !info.accepted.length) throw Object.assign(new Error('Recipient rejected'), {code:'RECIPIENT_REJECTED'});
    })();
    recent.set(key, record);
  }
  try {
    await record.promise;
    return res.status(200).json({ok:true,channels:{email:'accepted',sms:'not_configured',whatsapp:'not_configured'}});
  } catch (error) {
    // Do not log message bodies, credentials or raw SMTP responses.
    console.error('OHGS email delivery failed:', clean(error?.code || 'SMTP_ERROR', 40));
    return res.status(502).json({ok:false,error:'Please contact OHGS on WhatsApp or by phone'});
  }
};
