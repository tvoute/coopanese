import { createRequire } from 'node:module'; const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2];
const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['microphone'], colorScheme: 'dark' });
await ctx.addInitScript(() => { globalThis.__coopFeedbackUrl = "http://127.0.0.1:9/feedback-stand-in"; }); await ctx.route('http://127.0.0.1:9/**', r => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{"ok":false,"error":"bad"}' })); // the stand-in answers like a relay with no backup
const p = await ctx.newPage(); const errs = [];
p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.message));
await p.addInitScript(() => { if (!localStorage['coopanese.v1']) localStorage['coopanese.v1'] = JSON.stringify({ version: 1, profile: { onboarded: true, name: 'Cooper', partner: 'Mei', relatives: ['mother'], targetDate: '2027-05-26', targetLevel: 'level2', minutes: 15, startDate: '2026-11-26' }, units: { 'u01-hello': { started: true } } }); });
async function answerAll(max) {
  for (let i = 0; i < max; i++) {
    await p.waitForTimeout(120);
    const q = await p.evaluate(() => window.__coopQ && { type: window.__coopQ.type, answer: window.__coopQ.answer });
    const choice = p.locator('.choice:not([disabled])');
    if (await choice.count() && q && q.answer != null) { await choice.nth(q.answer).click(); await p.waitForTimeout(80); await p.getByRole('button', { name: 'Continue', exact: true }).click(); continue; }
    const skip = p.getByRole('button', { name: /^(Skip|Continue)$/ }); if (await p.locator('.rec').count() && await skip.count()) { await p.locator('.rec').click(); await p.waitForTimeout(1200); await p.locator('.rec').click(); await p.waitForTimeout(900); await p.getByRole('button', { name: /^(Skip|Continue)$/ }).last().click(); continue; }
    break;
  }
}
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/check/u01-hello'); await p.waitForTimeout(600); await answerAll(12);
await p.screenshot({ path: OUT + '/w2-check.png' }); console.log('check:', (await p.locator('.screen').innerText()).replace(/\n+/g, ' | ').slice(0, 160));
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/leveltest/novice1'); await p.waitForTimeout(500); await p.getByRole('button', { name: 'Begin' }).click(); await answerAll(30);
await p.screenshot({ path: OUT + '/w2-level.png' }); console.log('level:', (await p.locator('.screen').innerText()).replace(/\n+/g, ' | ').slice(0, 300));
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/progress'); await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/w2-progress.png' });
await p.goto('http://localhost:' + (process.env.PORT || 8765) + '/#/today'); await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/w2-today.png' });
console.log('ERRORS', JSON.stringify(errs));
await b.close();
