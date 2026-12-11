import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'] });
await ctx.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await ctx.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup
const p = await ctx.newPage();
p.on('console', m => console.log('C:', m.type(), m.text().slice(0, 300)));
p.on('pageerror', e => console.log('PAGEERROR', e.message, e.stack.split('\n').slice(0,4).join(' | ')));
await p.addInitScript(() => { if (!localStorage['coopanese.v1']) localStorage['coopanese.v1'] = JSON.stringify({ version: 1, profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' } }); });
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/unit/u01-hello'); await p.waitForTimeout(800); console.log('BODY', (await p.evaluate(() => document.body.innerText)).slice(0,200)); await p.getByRole('button', { name: /Start this unit|Practise words/ }).click({timeout:4000}); await p.waitForTimeout(500);
await p.locator('.rec').click(); await p.waitForTimeout(1800); await p.locator('.rec').click(); await p.waitForTimeout(1500);
console.log('after rec', await p.evaluate(() => document.querySelector('.result')?.innerText));
const t0 = Date.now();
await p.getByRole('button', { name: 'Got it' }).click({ timeout: 5000 }).catch(e => console.log('click1 fail', e.message.split('\n')[0]));
console.log('click took', Date.now() - t0);
const r = await Promise.race([p.evaluate(() => document.querySelector('.flash')?.innerText.slice(0, 80)), new Promise(r => setTimeout(() => r('UNRESPONSIVE'), 4000))]);
console.log('state:', r);
await b.close();
