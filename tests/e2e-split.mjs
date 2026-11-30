// 발표용 동시 시연 화면에서 18단계 시나리오를 한 화면으로 진행
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
const URL = 'http://localhost:8765/index.html';
const SHOTS = '/home/claude/work/test/shots';
const log = (...a) => console.log('•', ...a);
const errors = [];
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
await ctx.addInitScript(() => (window.__ST_SPEED = 12));
const p = await ctx.newPage();
p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
p.on('console', (m) => m.type() === 'error' && errors.push('console: ' + m.text()));

await p.goto(URL);
await p.getByRole('button', { name: /발표용 동시 시연/ }).click();
await p.waitForSelector('text=SITETALK 동시 시연');
const F = p.locator('.split-col').nth(0);
const W = p.locator('.split-col').nth(1);
const A = p.locator('.split-col').nth(2);
await W.locator('text=근로자 화면 대기 중').waitFor();
log('split opened, worker waiting');
const adminBefore = await A.locator('.adm-kpis .kpi').nth(1).locator('.v').innerText();

// 반장
await F.getByRole('button', { name: '오늘의 안전교육 시작하기' }).click();
await F.getByRole('button', { name: '데모 현장 이미지 사용' }).click();
await F.getByRole('radio', { name: '비계 설치' }).click();
await F.getByRole('button', { name: 'AI 위험 분석 시작' }).click();
await F.getByRole('button', { name: '위험 분석 결과 확인 완료' }).click({ timeout: 20000 });
await F.getByRole('button', { name: '다음: 번역 언어 선택' }).click({ timeout: 15000 });
await F.locator('.lang-btn', { hasText: '베트남어' }).click();
await F.getByRole('button', { name: /다음: 교육 영상 생성/ }).click();
await F.getByRole('button', { name: '다음: 최종 확인' }).click({ timeout: 20000 });
await F.locator('label.ck.card input').check();
await F.getByRole('button', { name: '최종 승인 및 발송' }).click();
await p.getByRole('dialog').getByRole('button', { name: '승인 및 발송' }).click();
await F.locator('text=최종 승인 완료').waitFor();
log('foreman approved');

// 근로자 칸 자동 전환
await W.locator('.lang-btn').first().waitFor({ timeout: 5000 });
log('worker column auto-opened');
await p.screenshot({ path: `${SHOTS}/30-split-approved.png` });
await W.locator('.lang-btn', { hasText: 'Tiếng Việt' }).click();
await W.locator('button', { hasText: '응우옌 반 안' }).click();
await W.locator('.m-foot button').click();
await W.locator('.player .center-play').click();
await W.locator('.m-foot button:not([disabled])').waitFor({ timeout: 20000 });
await W.locator('.m-foot button').click();
const sid = await F.locator('.qr-box .mono').innerText();
const quiz = await p.evaluate((id) => JSON.parse(localStorage.getItem('sitetalk:db:v3')).sessions.find((s) => s.id === id).quiz, sid);
for (const q of quiz.questions) {
  await W.locator('.q-opt:not([disabled])').first().waitFor();
  await W.locator('.q-opt').nth(q.answer).click();
  await W.locator('.m-foot button').click();
  await W.locator('.fb.ok').waitFor();
  await W.locator('.m-foot button').click();
}
await W.locator('.result-ic.ok').waitFor();
await W.locator('.m-foot button').click();
const box = await W.locator('.sig-wrap canvas').boundingBox();
await p.mouse.move(box.x + 30, box.y + 100);
await p.mouse.down();
for (let i = 0; i < 16; i++) await p.mouse.move(box.x + 30 + i * 16, box.y + 100 + Math.cos(i) * 40, { steps: 2 });
await p.mouse.up();
await W.locator('.m-foot button').click();
await W.locator('[data-sign-confirm]').click(); // 5단계: 서명 확인 창
await W.locator('text=Bạn đã hoàn thành').waitFor();
log('worker completed 3/3');
await p.waitForTimeout(600);
// 반장 칸: 진행 현황
await F.getByRole('button', { name: '진행 현황' }).click();
await F.locator('text=응우옌 반 안').waitFor();
const fText = await F.innerText();
log('foreman sees completion:', /1\s*\/\s*2명/.test(fText));
const adminAfter = await A.locator('.adm-kpis .kpi').nth(1).locator('.v').innerText();
log('admin 교육 대상 before/after:', adminBefore.replace(/\n/g, ''), '→', adminAfter.replace(/\n/g, ''));
const aText = await A.innerText();
log('admin lists new session:', aText.includes(sid));
await p.screenshot({ path: `${SHOTS}/31-split-done.png` });

// 반장 앱 → '근로자 화면 (시연)' 앱 안 이동, 시연 메뉴 → 근로자 참여 버튼
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await ctx.storageState() });
const mp = await m.newPage();
mp.on('pageerror', (e) => errors.push('mobile pageerror: ' + e.message));
await mp.goto(URL + '#f-share-' + sid);
await mp.getByRole('button', { name: /근로자 화면/ }).click();
await mp.locator('.lang-btn').first().waitFor();
log('in-app worker nav ok; demo menu visible for presenter:', (await mp.locator('.demo-bar button').count()) > 0);
await mp.goto(URL + '#start');
await mp.reload();
await mp.getByRole('button', { name: /근로자로 교육 참여하기/ }).click();
await mp.locator('.lang-btn').first().waitFor();
log('entry worker button ok');
// 반장 설정: 데모 초기화
await mp.goto(URL + '#f-settings');
await mp.reload();
await mp.screenshot({ path: `${SHOTS}/32-settings.png` });
await mp.getByRole('button', { name: /데모 데이터 초기화/ }).click();
await mp.getByRole('dialog').getByRole('button').last().click();
await mp.waitForTimeout(500);
const after = await mp.evaluate(() => JSON.parse(localStorage.getItem('sitetalk:db:v3')).sessions.filter((s) => !s.seeded).length);
log('reset leaves user sessions:', after);
await mp.goto(URL + '#f-records');
await mp.reload();
await mp.waitForTimeout(400);
await mp.screenshot({ path: `${SHOTS}/33-records.png` });

console.log('\nERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
