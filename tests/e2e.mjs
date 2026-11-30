// SITETALK 전체 시연 시나리오 자동 테스트 (18단계)
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');

const URL = 'http://localhost:8765/index.html';
const SHOTS = '/home/claude/work/test/shots';
const log = (...a) => console.log('•', ...a);
const errors = [];

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox'] });
const mobile = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: false, acceptDownloads: true };
const ctx = await browser.newContext(mobile);
await ctx.addInitScript(() => {
  window.__ST_SPEED = 12;
});
const page = await ctx.newPage();
const watch = (p, tag) => {
  p.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/fonts\.g|ERR_|net::/.test(m.text()) && errors.push(`[${tag}] console: ${m.text()}`));
};
watch(page, 'main');
const shot = async (p, name) => p.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
const clickText = async (p, text, opts = {}) => p.getByRole('button', { name: text, exact: false }).first().click(opts);

// 1. 첫 화면
await page.goto(URL);
await page.waitForSelector('text=오늘의 위험을');
await shot(page, '01-entry');
log('1 entry ok');

// 2. 반장 홈
await clickText(page, '반장으로 시작하기');
await page.waitForSelector('text=김정호 반장님');
await shot(page, '02-foreman-home');
log('2 home ok');

// 3. 교육 시작 → 촬영
await clickText(page, '오늘의 안전교육 시작하기');
await page.waitForSelector('text=작업 현장을 촬영해 주세요');
// 사진 없이 분석 시도 → 오류
await clickText(page, 'AI 위험 분석 시작');
await page.waitForSelector('text=현장 사진을 1장 이상 등록해 주세요');
log('3a no-photo error ok');
// 잘못된 파일 형식
const inputs = page.locator('input[type=file]');
await inputs.nth(1).setInputFiles('/home/claude/work/test/note.txt');
await page.waitForSelector('text=이미지 파일(JPG, PNG)만');
log('3b wrong-type error ok');
// 실제 사진 업로드 + 데모 사진
await inputs.nth(1).setInputFiles('/home/claude/work/test/site.jpg');
await page.waitForSelector('button[aria-label="사진 1 삭제"]');
await clickText(page, '데모 현장 이미지 사용');
await page.waitForSelector('button[aria-label="사진 2 삭제"]');
// 작업 유형 없이 → 오류
await clickText(page, 'AI 위험 분석 시작');
await page.waitForSelector('text=작업 유형을 선택해 주세요');
await page.getByRole('radio', { name: '비계 설치' }).click();
await shot(page, '03-capture');
log('3 capture ok');

// 4. 분석
await clickText(page, 'AI 위험 분석 시작');
await page.waitForSelector('text=데모 분석 결과', { timeout: 20000 });
await page.waitForSelector('text=위험 분석 결과 확인 완료');
const hzCount = await page.locator('article.hz').count();
log('4 analysis hazards:', hzCount);
await shot(page, '04-analysis');
// 데모 사진(2번)으로 전환하고 bbox 클릭
await page.getByRole('tab', { name: '사진 2' }).click().catch(() => {});
await page.waitForTimeout(200);
const bboxes = await page.locator('.bbox').count();
log('   bboxes on photo:', bboxes);
// 위험 요소 추가
await clickText(page, '위험 요소 추가');
await page.fill('#hz-where', '3층 자재 인양구 하부');
await page.getByRole('dialog').getByRole('button', { name: '끼임' }).click();
await page.getByRole('dialog').getByRole('button', { name: '저장' }).click();
await page.waitForSelector('text=3층 자재 인양구 하부');
// 방금 추가한 것 삭제
const added = page.locator('article.hz', { hasText: '3층 자재 인양구 하부' });
await added.getByRole('button', { name: /삭제/ }).click();
await page.getByRole('dialog').getByRole('button', { name: '삭제' }).click();
await page.waitForTimeout(300);
log('   add/delete hazard ok, now', await page.locator('article.hz').count());
await shot(page, '04b-analysis-photo2');
await clickText(page, '위험 분석 결과 확인 완료');

// 5. 스크립트
await page.waitForSelector('text=다음: 번역 언어 선택', { timeout: 15000 });
await shot(page, '05-script');
log('5 script ok');
await clickText(page, '다음: 번역 언어 선택');

// 6. 언어 (베트남어)
await page.waitForSelector('text=어떤 언어로 교육할까요?');
await page.locator('.lang-btn', { hasText: '베트남어' }).click();
await page.waitForSelector('text=샘플 번역 · 원어민 검수 필요');
await shot(page, '06-lang');
log('6 lang ok');
await clickText(page, '다음: 교육 영상 생성');

// 7. 영상
await page.waitForSelector('text=다음: 최종 확인', { timeout: 20000 });
await shot(page, '07-video');
log('7 video ok');
await clickText(page, '다음: 최종 확인');

// 8. 승인 — 승인 전 링크 없음 확인
await page.waitForSelector('text=교육 내용을 최종 확인해 주세요.');
const approveBtn = page.getByRole('button', { name: '최종 승인 및 발송' });
log('8 approve disabled before agree:', await approveBtn.isDisabled());
const sessionId = await page.locator('.sum-row .mono').first().innerText();
log('   session id', sessionId);
await shot(page, '08-approve');
await page.locator('label.ck.card input').check();
await approveBtn.click();
await page.getByRole('dialog').getByRole('button', { name: '승인 및 발송' }).click();

// 9. QR
await page.waitForSelector('text=최종 승인 완료');
const qrText = await page.locator('svg[data-qr]').getAttribute('data-qr');
log('9 share ok, link:', qrText);
await page.locator('.qr-box svg[data-qr]').screenshot({ path: `${SHOTS}/qr.png` });
await shot(page, '09-share');

// 10. 근로자 화면(같은 브라우저 다른 탭 = 같은 기기)
const w = await ctx.newPage();
watch(w, 'worker');
await w.goto(qrText);
await w.waitForSelector('.lang-btn');
await shot(w, '10-worker-lang');
log('10 worker lang page ok; demo menu hidden:', (await w.locator('.demo-bar button').count()) === 0);
await w.locator('.lang-btn', { hasText: 'Tiếng Việt' }).click();
await w.waitForSelector('text=팜 반 롱');
await w.locator('button', { hasText: '팜 반 롱' }).click();
await w.waitForSelector('text=Đào tạo an toàn hôm nay');
await shot(w, '11-worker-intro');
log('11 intro ok');
await w.locator('.m-foot button').click();
// 영상
await w.waitForSelector('.player');
await w.waitForTimeout(300);
await w.locator('.player .center-play').click().catch(async () => w.locator('.player button[aria-label*="재생"]').first().click());
await w.waitForTimeout(800);
await shot(w, '12-worker-video');
await w.waitForSelector('.m-foot button:not([disabled])', { timeout: 20000 });
log('12 video watched ok');

// 새로고침 복원 확인
await w.reload();
await w.waitForSelector('.player');
log('   reload keeps stage video:', await w.locator('.m-foot button:not([disabled])').count());
await w.locator('.m-foot button').click();

// 퀴즈: 1번 일부러 오답
await w.waitForSelector('.q-opt');
await shot(w, '13-worker-quiz1');
const q1 = w.locator('.q-opt');
// 정답 index를 알아내기 위해 DB 조회
const quiz = await w.evaluate((id) => JSON.parse(localStorage.getItem('sitetalk:db:v3')).sessions.find((s) => s.id === id).quiz, sessionId);
const answers = quiz.questions.map((q) => q.answer);
log('   quiz', quiz.questions.map((q) => `${q.id}:${q.answer}`).join(', '));
await q1.nth(1 - answers[0]).click();
await w.locator('.m-foot button').click();
await w.waitForSelector('.fb.bad');
await shot(w, '13b-worker-wrong');
await w.locator('.fb button').click();
await w.waitForSelector('[role=dialog] .player');
await w.waitForTimeout(500);
await shot(w, '13c-worker-replay');
await w.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
await w.locator('.m-foot button').click();
// 2번 정답
await w.waitForSelector('.q-opt:not([disabled])');
await w.locator('.q-opt').nth(answers[1]).click();
await w.locator('.m-foot button').click();
await w.waitForSelector('.fb.ok');
const fbText = await w.locator('.fb.ok').innerText();
log('   correct feedback:', fbText.replace(/\n/g, ' / '));
await shot(w, '14-worker-correct');
await w.locator('.m-foot button').click();
// 3번 정답
await w.waitForSelector('.q-opt:not([disabled])');
await w.locator('.q-opt').nth(answers[2]).click();
await w.locator('.m-foot button').click();
await w.waitForSelector('.fb.ok');
await w.locator('.m-foot button').click();
await w.waitForSelector('.result-ic');
await shot(w, '15-worker-result');
log('15 result:', (await w.locator('.t-num').first().innerText()).replace(/\n/g, ''));
await w.locator('.m-foot button').click();
// 서명: 빈 서명 제출 → 오류
await w.waitForSelector('.sig-wrap canvas');
await w.locator('.m-foot button').click();
await w.waitForSelector('.notice-danger');
log('16a empty signature blocked');
const box = await w.locator('.sig-wrap canvas').boundingBox();
await w.mouse.move(box.x + 40, box.y + 120);
await w.mouse.down();
for (let i = 0; i < 20; i++) await w.mouse.move(box.x + 40 + i * 14, box.y + 120 - Math.sin(i / 2) * 50, { steps: 2 });
await w.mouse.up();
await w.mouse.move(box.x + 120, box.y + 60);
await w.mouse.down();
await w.mouse.move(box.x + 200, box.y + 150, { steps: 6 });
await w.mouse.up();
await shot(w, '16-worker-sign');
await w.locator('.m-foot button').click();
// 5단계: 제출 전 서명 확인 창 (서명의 의미 안내)
await w.locator('[data-sign-confirm]').click();
await w.waitForSelector('text=Bạn đã hoàn thành đào tạo an toàn.');
await w.waitForSelector('text=안전교육이 완료되었습니다.');
await shot(w, '17-worker-done');
log('17 worker done ok');

// 18. 반장 화면 반영
await page.bringToFront();
await page.getByRole('button', { name: '진행 현황' }).click();
await page.waitForTimeout(600);
await shot(page, '18-foreman-session');
const doneTxt = await page.locator('body').innerText();
log('18 foreman shows 완료:', /완료/.test(doneTxt), '| 팜 반 롱 row:', doneTxt.includes('팜 반 롱'));

// 관리자 (PC)
const adm = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
// 같은 데이터 공유를 위해 localStorage 복사
const storage = await ctx.storageState();
await adm.close();
const admCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, storageState: storage });
const a = await admCtx.newPage();
watch(a, 'admin');
await a.goto(URL + '#admin');
await a.waitForSelector('text=안전교육 현황 대시보드');
await a.waitForTimeout(800);
await shot(a, '19-admin');
const admBody = await a.locator('body').innerText();
log('19 admin shows new session:', admBody.includes(sessionId));
// 리포트 PDF
await a.locator('tr', { hasText: sessionId }).getByRole('button', { name: '리포트' }).click();
await a.waitForSelector('.pdf-prev img', { timeout: 20000 });
await shot(a, '20-admin-report');
const [dl] = await Promise.all([a.waitForEvent('download', { timeout: 10000 }), a.getByRole('button', { name: 'PDF 다운로드' }).click()]);
const pdfPath = `${SHOTS}/report.pdf`;
await dl.saveAs(pdfPath);
log('20 report pdf downloaded:', dl.suggestedFilename());
await a.keyboard.press('Escape');
for (const r of ['admin-sites', 'admin-workers', 'admin-risk', 'admin-reports']) {
  await a.goto(URL + '#' + r);
  await a.waitForTimeout(500);
  await shot(a, `21-${r}`);
}
// 근로자 검색/필터
await a.goto(URL + '#admin-workers');
await a.fill('input[aria-label="근로자 검색"]', '팜');
await a.waitForTimeout(200);
log('21 worker search rows:', await a.locator('tbody tr').count());

// 다른 기기(새 브라우저, 저장소 없음)에서 링크 열기 → 스냅샷 복원
const other = await browser.newContext(mobile);
await other.addInitScript(() => (window.__ST_SPEED = 12));
const o = await other.newPage();
watch(o, 'other-device');
await o.goto(qrText);
await o.waitForSelector('.lang-btn');
await o.locator('.lang-btn', { hasText: 'Tiếng Việt' }).click();
await o.waitForSelector('text=응우옌 반 안');
log('22 other device restores session from link ok');
// 잘못된 링크
await o.goto(URL + '#w-TBM-000000-ZZZZ');
await o.reload();
await o.waitForSelector('text=유효하지 않은 교육 링크입니다');
await shot(o, '22-invalid-link');
log('22 invalid link ok');

// 승인 전 교육 링크 (같은 기기에서 초안 ID)
await page.goto(URL + '#f-capture');
await page.waitForSelector('text=작업 현장을 촬영해 주세요');
await page.waitForTimeout(500);
const draftId = await page.evaluate(() => JSON.parse(localStorage.getItem('sitetalk:db:v3')).draftId);
await page.goto(URL + '#w-' + draftId);
await page.reload();
await page.waitForSelector('text=아직 승인되지 않은 교육입니다');
log('23 draft link blocked ok');

// 동시 시연 화면
const sp = await browser.newContext({ viewport: { width: 1600, height: 960 }, storageState: storage });
const s = await sp.newPage();
watch(s, 'split');
await s.goto(URL + '#split');
await s.waitForTimeout(1200);
await shot(s, '24-split');
log('24 split ok');

console.log('\nERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
