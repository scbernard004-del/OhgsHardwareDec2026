import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import test from 'node:test';
import { verifyVisibleContent } from './verify-visible-content.mjs';

const apiSource = fs.readFileSync(new URL('./api/notify.js', import.meta.url), 'utf8');
const clientSource = fs.readFileSync(new URL('./ohgs-email-notifications.js', import.meta.url), 'utf8');
const emailEnv = {SMTP_HOST:'smtp.test.invalid',SMTP_PORT:'465',SMTP_USER:'sender@test.invalid',SMTP_PASS:'unit-test-only',NOTIFY_TO_EMAIL:'owner@test.invalid'};
function api(env = emailEnv, deliver = async () => ({accepted:['owner@test.invalid']})) {
  const messages = [], options = [], logs = [];
  const context = vm.createContext({module:{exports:{}},process:{env:{...env}},URL,Buffer,Date,console:{error(...args){logs.push(args.join(' '));}},require(name){
    assert.equal(name,'nodemailer');
    return {createTransport(config){options.push(config);return {async sendMail(message){messages.push(message);return deliver(message);}};}};
  }});
  vm.runInContext(apiSource,context);
  return {messages,options,logs,async request(body = {eventType:'whatsapp_click',requestId:'request-123'}, overrides = {}) {
    const req = {method:'POST',body,headers:{'content-type':'application/json',host:'ohgs.test.invalid',origin:'https://ohgs.test.invalid','x-forwarded-for':'192.0.2.1'},...overrides};
    const result = {code:200,headers:{},body:null};
    const res = {setHeader(k,v){result.headers[k]=v;},status(code){result.code=code;return this;},json(value){result.body=value;return this;},end(){return this;}};
    await context.module.exports(req,res);
    return result;
  }};
}
const enquiry = {eventType:'form_submission',requestId:'enquiry-123',name:'Asha',phone:'+255 712 345 678',message:'Please quote a water pump.'};

test('health distinguishes configuration from delivery and inactive phone channels',async () => {
  for (const [env,configured] of [[{},false],[emailEnv,true]]) {
    const service = api(env), response = await service.request(undefined,{method:'GET'});
    assert.equal(response.body.channels.email.configured,configured);
    assert.equal(response.body.channels.email.deliveryVerified,false);
    assert.equal(response.body.channels.sms.configured,false);
    assert.equal(response.body.channels.whatsapp.configured,false);
    assert.equal(response.headers['Cache-Control'],'no-store');
    assert.equal(service.messages.length,0);
    assert.ok(!JSON.stringify(response).includes('unit-test-only'));
    assert.ok(!JSON.stringify(response).includes('owner@test.invalid'));
  }
});
test('missing or placeholder SMTP settings do not produce false success',async () => {
  for (const env of [{},{...emailEnv,SMTP_PASS:'YOUR_GMAIL_APP_PASSWORD'},{...emailEnv,SMTP_PORT:'not-a-port'}]) {
    const service = api(env), response = await service.request(enquiry);
    assert.equal(response.code,503); assert.equal(response.body.ok,false); assert.equal(service.messages.length,0);
  }
});
test('invalid methods, payloads, origins and incomplete forms never send email',async () => {
  const cases = [
    [{}, {method:'DELETE'},405],
    ['{broken',{},400], [[],{},400], ['null',{},400],
    [{eventType:'page_view'},{},400],
    [{...enquiry,name:'A'},{},400], [{...enquiry,phone:'1234'},{},400],
    [{...enquiry,message:'Hi'},{},400], [{...enquiry,email:'invalid email'},{},400],
    [{...enquiry,message:'x'.repeat(13000)},{},413],
    [enquiry,{headers:{'content-type':'text/plain'}},415],
    [enquiry,{headers:{'content-type':'application/json',host:'ohgs.test.invalid',origin:'https://other.test.invalid'}},403]
  ];
  for (const [body,overrides,code] of cases) {
    const service = api(), response = await service.request(body,overrides);
    assert.equal(response.code,code); assert.equal(response.body.ok,false); assert.equal(service.messages.length,0);
  }
});
test('honeypot submissions are silently discarded',async () => {
  const service=api(), response=await service.request({...enquiry,website:'bot.invalid'});
  assert.equal(response.code,200); assert.equal(service.messages.length,0);
});
test('enquiry emails use the fixed owner address, escaped fields and a private page path',async () => {
  const service=api(), response=await service.request({...enquiry,name:'Asha <script>alert(1)</script>',email:'customer@test.invalid',to:'attacker@test.invalid',page:'/products?secret=private#fragment',product:'Pump\r\nBcc: attacker@test.invalid',message:'Need <b>two</b> pumps & fittings.\nPlease call.'});
  assert.equal(response.code,200); assert.equal(response.body.channels.email,'accepted');
  assert.equal(response.body.channels.sms,'not_configured');
  const mail=service.messages[0];
  assert.equal(mail.to,'owner@test.invalid'); assert.equal(mail.replyTo,'customer@test.invalid');
  assert.match(mail.html,/&lt;script&gt;/); assert.ok(!mail.html.includes('<script>'));
  assert.match(mail.html,/&lt;b&gt;two&lt;\/b&gt;/); assert.match(mail.html,/&amp; fittings/);
  assert.ok(!mail.subject.includes('\r')); assert.ok(!mail.subject.includes('\n'));
  assert.match(mail.text,/Page: \/products\n/); assert.ok(!mail.text.includes('secret='));
  assert.ok(!mail.text.includes('192.0.2.1')); assert.match(mail.text,/No payment or purchase is confirmed/);
  assert.equal(service.options[0].secure,true); assert.equal(service.options[0].connectionTimeout,5000);
  assert.equal(service.options[0].tls,undefined);
});
test('contact clicks are clearly distinguished from purchases',async () => {
  for (const eventType of ['whatsapp_click','phone_click','contact_click']) {
    const service=api(), response=await service.request({eventType,product:'Rain coat',page:'https://other.test.invalid/private'});
    assert.equal(response.code,200); assert.match(service.messages[0].text,/contact-button click/);
    assert.match(service.messages[0].text,/does not confirm/); assert.match(service.messages[0].text,/Page: \/\n/);
  }
});
test('concurrent retries with the same request ID send only one email',async () => {
  const service=api(); const responses=await Promise.all([service.request(enquiry),service.request(enquiry)]);
  assert.deepEqual(responses.map(r=>r.code),[200,200]); assert.equal(service.messages.length,1);
});
test('SMTP failure and rejected recipients return failure without leaking secrets',async () => {
  const failed = api(emailEnv,async()=>{throw Object.assign(new Error('unit-test-only secret transcript'),{code:'EAUTH'});});
  const response=await failed.request(enquiry); assert.equal(response.code,502); assert.equal(response.body.ok,false);
  assert.ok(!JSON.stringify(response).includes('unit-test-only')); assert.ok(!failed.logs.join(' ').includes('secret transcript'));
  const rejected=api(emailEnv,async()=>({accepted:[],rejected:['owner@test.invalid']}));
  assert.equal((await rejected.request(enquiry)).code,502);
});
test('rate limits stop new events while allowing a known retry without another send',async () => {
  const service=api();
  for (let i=0;i<12;i++) assert.equal((await service.request({...enquiry,requestId:'request-'+String(i).padStart(4,'0')})).code,200);
  assert.equal((await service.request({...enquiry,requestId:'request-0000'})).code,200);
  const response=await service.request({...enquiry,requestId:'request-over-limit'});
  assert.equal(response.code,429); assert.equal(response.headers['Retry-After'],'60'); assert.equal(service.messages.length,12);
});

function browser({ok=true,protocol='https:',language='en',session=new Map()}={}) {
  const handlers={}, requests=[], attrs=new Map(), classes=new Set();
  const text={textContent:'Send request',getAttribute(name){return {'data-en':'Send request','data-sw':'Tuma ombi'}[name];}};
  const button={disabled:false,classList:{add(n){classes.add(n);},remove(n){classes.delete(n);}},setAttribute(k,v){attrs.set(k,v);},removeAttribute(k){attrs.delete(k);},querySelector(){return text;}};
  const status={classList:{toggle(n,v){v?classes.add(n):classes.delete(n);}},textContent:''};
  const fallback={href:''};
  const form={dataset:{},values:{name:'Asha',phone:'+255 712 345 678',message:'Please quote a pump.'},resetCount:0,valid:true,matches(selector){return selector==='form.contact-form';},checkValidity(){return this.valid;},reportValidity(){this.reported=true;},getAttribute(name){return name==='data-product'?'Website inquiry':null;},querySelector(selector){return selector==='button[type="submit"]'?button:selector==='.ohgs-form-status'?status:selector==='.contact-whatsapp-fallback'?fallback:null;},reset(){this.resetCount++;this.values={};}};
  const context=vm.createContext({document:{documentElement:{lang:language},title:'OHGS',addEventListener(type,fn){handlers[type]=fn;},querySelector(){return {textContent:'Tools and equipment'};}},window:{location:{protocol,pathname:'/contact'},crypto:{randomUUID(){return 'client-request-123';}}},sessionStorage:{getItem(k){return session.get(k)||null;},setItem(k,v){session.set(k,v);}},FormData:class{constructor(value){this.values=value.values;}get(k){return this.values[k];}},AbortController,setTimeout,clearTimeout,fetch:async(url,options)=>{requests.push({url,options,payload:JSON.parse(options.body)});return {ok,json:async()=>({ok})};}});
  vm.runInContext(clientSource,context);
  return {form,button,status,fallback,requests,async submit(){return handlers.submit({target:form,preventDefault(){}});},click(href,product='Rain coat'){
    const link={getAttribute(name){return name==='href'?href:name==='data-product'?product:null;},textContent:'Contact OHGS',closest(){return null;}};
    handlers.click({target:{closest(){return link;}}});
  }};
}
test('successful forms send one enquiry, restore the button and reset customer fields',async()=>{
  const page=browser(); await page.submit();
  assert.equal(page.requests.length,1); assert.equal(page.requests[0].payload.eventType,'form_submission');
  assert.equal(page.requests[0].payload.phone,'+255 712 345 678'); assert.equal(page.form.resetCount,1);
  assert.match(page.status.textContent,/has been sent/); assert.equal(page.button.disabled,false);
});
test('failed or local-file forms retain customer details and offer a prefilled WhatsApp fallback',async()=>{
  for (const settings of [{ok:false},{protocol:'file:'}]) {
    const page=browser(settings); await page.submit();
    assert.equal(page.form.values.name,'Asha'); assert.equal(page.form.resetCount,0);
    assert.match(page.status.textContent,/not been confirmed/); assert.equal(page.button.disabled,false);
    assert.match(page.fallback.href,/^https:\/\/wa.me\/255689528193\?text=/);
    assert.ok(decodeURIComponent(page.fallback.href).includes('Please quote a pump.'));
  }
});
test('invalid fields do not send, and Kiswahili users receive a translated status',async()=>{
  const invalid=browser(); invalid.form.valid=false; await invalid.submit(); assert.equal(invalid.requests.length,0); assert.equal(invalid.form.reported,true);
  const sw=browser({language:'sw'}); await sw.submit(); assert.match(sw.status.textContent,/Ombi lako limetumwa OHGS/);
});
test('ordinary navigation is silent; WhatsApp/call clicks are deduplicated across pages',async()=>{
  const session=new Map(), page=browser({session});
  page.click('/products'); page.click('https://www.instagram.com/olotuhardware/');
  assert.equal(page.requests.length,0);
  page.click('https://wa.me/255689528193?text=Hello'); page.click('https://wa.me/255689528193?text=Hello');
  page.click('tel:+255689528193');
  assert.equal(page.requests.length,2); assert.equal(page.requests[0].payload.eventType,'whatsapp_click'); assert.equal(page.requests[1].payload.eventType,'phone_click');
  const next=browser({session}); next.click('https://wa.me/255689528193?text=Hello'); assert.equal(next.requests.length,0);
});
test('a stale announcement in a page or diagnostic script fails the build guard',()=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'ohgs-visible-'));
  try {
    for (const file of ['index.html','ohgs-deployment-check.js']) {
      fs.writeFileSync(path.join(directory,file),'New flyers');
      assert.throws(()=>verifyVisibleContent(directory),/Outdated artwork announcement/);
      fs.writeFileSync(path.join(directory,file),'Tools and rainwear');
    }
    assert.equal(verifyVisibleContent(directory),2);
  } finally {fs.rmSync(directory,{recursive:true,force:true});}
});
