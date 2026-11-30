// SITETALK 고도화 기능 E2E 테스트 (단계별로 추가)
// 실행: dist를 8765 포트로 띄운 뒤 node tests/e2e-upgrade.mjs
import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');

const URL = 'http://localhost:8765/index.html';
const results = [];
const errors = [];
const ok = (name, cond, extra = '') => { results.push([name, !!cond, extra]); console.log(cond ? '  ✓' : '  ✗', name, extra); };

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, acceptDownloads: true });
await ctx.addInitScript(() => { window.__ST_SPEED = 12; });
const watch = (p, tag) => {
  p.on('pageerror', (e) => errors.push(`[${tag}] pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !/fonts\.g|ERR_|net::/.test(m.text()) && errors.push(`[${tag}] console: ${m.text()}`));
};
const page = await ctx.newPage();
watch(page, 'foreman');
const btn = (p, name) => p.getByRole('button', { name, exact: false }).first();
const db = async (p) => (await p.waitForTimeout(350), p.evaluate(() => JSON.parse(localStorage.getItem('sitetalk:db:v3'))));
const STAGE = (n) => console.log(`\n[${n}]`);

// ── 공통: 반장이 교육을 만들어 분석 화면까지
await page.goto(URL);
await page.evaluate(() => localStorage.clear());
await page.goto(URL + '#f-home');
await page.waitForSelector('text=김정호 반장님');
await btn(page, '오늘의 안전교육 시작하기').click();
await page.waitForSelector('text=작업 현장을 촬영해 주세요');
await btn(page, '데모 현장 이미지 사용').click();
await page.getByRole('radio', { name: '비계 설치' }).click();
await btn(page, 'AI 위험 분석 시작').click();
await page.waitForSelector('text=위험 분석 결과 확인 완료', { timeout: 30000 });

STAGE('1단계 · AI 제안과 반장 검토 구분');
{
  const body = await page.locator('body').innerText();
  ok('임의 신뢰도 % 표시 없음', !/신뢰도\s*\d+%/.test(body));
  ok('AI 제안(데모 예시) 출처 표시', body.includes('AI 제안 (데모 예시)'));
  ok('검토 전 상태 표시', body.includes('반장 검토 전'));
  ok('위험 원인·예상 사고 표시', body.includes('위험 원인') && body.includes('예상 사고'));
  const first = page.locator('article.hz').first();
  await first.getByRole('button', { name: '현장 확인' }).click();
  await page.waitForTimeout(200);
  ok('현장 확인 → 반장 확인 완료', (await first.innerText()).includes('반장 확인 완료'));
  let d = await db(page);
  let s = d.sessions.find((x) => x.id === d.draftId);
  ok('검토 시각 저장(1건)', s.hazards.filter((h) => h.reviewedAt).length === 1);
  await btn(page, '위험 분석 결과 확인 완료').click();
  await page.waitForSelector('text=다음: 번역 언어 선택', { timeout: 30000 });
  d = await db(page);
  s = d.sessions.find((x) => x.id === d.draftId);
  ok('최종 확인 시 전체 검토 기록', s.hazards.every((h) => h.reviewedAt && h.reviewedBy) && !!s.hazardsConfirmedAt, JSON.stringify(s.hazards.map((h) => [!!h.reviewedAt, h.reviewedBy])) + ' ' + s.hazardsConfirmedAt);
}

// ── 공통: 승인·발송까지
await btn(page, '다음: 번역 언어 선택').click();
await page.waitForSelector('text=어떤 언어로 교육할까요?');
await page.locator('.lang-btn', { hasText: '베트남어' }).click();
await btn(page, '다음: 교육 영상 생성').click();
await page.waitForSelector('text=다음: 최종 확인', { timeout: 40000 });
await btn(page, '다음: 최종 확인').click();
await page.waitForSelector('text=교육 내용을 최종 확인해 주세요.');
const sessionId = await page.locator('.sum-row .mono').first().innerText();
await page.locator('label.ck.card input').check();
await page.getByRole('button', { name: '최종 승인 및 발송' }).click();
await page.getByRole('dialog').getByRole('button', { name: '승인 및 발송' }).click();
await page.waitForSelector('text=최종 승인 완료');
const qrText = await page.locator('svg[data-qr]').getAttribute('data-qr');

STAGE('2단계 · 위험 조치 추적 (테스트 D)');
{
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAIAAAAC64paAAAAKUlEQVR42mNkYPjPQApgHFUwqmBUwaiCUQWjCkYVjCoYVTCqYFTBYFYAAN5eAxGvXu0kAAAAAElFTkSuQmCC', 'base64');
  await page.goto(URL + '#f-session-' + sessionId);
  await page.waitForSelector('text=위험 조치');
  const items = page.locator('.fix-item');
  const n = await items.count();
  let d = await db(page);
  let s = d.sessions.find((x) => x.id === sessionId);
  ok('교육 상세에 위험 요소별 조치 항목', n === s.hazards.length && n > 0, `${n}/${s.hazards.length}`);
  ok('초기 상태 = 조치 전', (await items.first().innerText()).includes('조치 전'));
  await items.first().click();
  const dlg = page.getByRole('dialog', { name: '위험 조치 기록' });
  await dlg.waitFor();
  await dlg.getByRole('button', { name: '조치 완료', exact: true }).click();
  const save = dlg.getByRole('button', { name: '조치 완료 저장' });
  await save.click();
  ok('담당자 없이 완료 불가', (await dlg.getByRole('alert').innerText()).includes('담당자'));
  await dlg.getByLabel('조치 담당자').fill('김정호');
  await save.click();
  ok('조치 내용 없이 완료 불가', (await dlg.getByRole('alert').innerText()).includes('조치 내용'));
  await dlg.getByLabel('조치 내용').fill('개구부 덮개 설치, 안전난간 보강');
  await save.click();
  ok('사진 없이 완료 불가', (await dlg.getByRole('alert').innerText()).includes('사진'));
  d = await db(page);
  s = d.sessions.find((x) => x.id === sessionId);
  ok('검증 실패 시 데이터 변경 없음', !s.hazards[0].fix);
  await page.setInputFiles('[data-testid=fix-file]', { name: 'fix.png', mimeType: 'image/png', buffer: PNG });
  await dlg.locator('img.fix-ph').waitFor({ timeout: 5000 });
  ok('사진 미리보기', await dlg.locator('img.fix-ph').count() === 1);
  await save.click();
  await dlg.waitFor({ state: 'detached', timeout: 5000 });
  d = await db(page);
  s = d.sessions.find((x) => x.id === sessionId);
  const fx = s.hazards[0].fix;
  ok('완료 저장: 상태·담당·내용·사진·시각', fx && fx.status === 'DONE' && fx.assignee === '김정호' && fx.note.includes('개구부') && /^data:image\/jpeg/.test(fx.photo) && fx.doneAt > 0, JSON.stringify({ ...fx, photo: fx?.photo?.slice(0, 20) }));
  ok('변경 이력 기록', fx.log.length === 1 && fx.log[0].text.startsWith('조치 완료'));
  ok('스크립트·영상 유지', !!s.script && !!s.video && s.status === 'DISTRIBUTED');
  ok('목록에 조치 완료 · 원청 확인 대기', (await items.first().innerText()).includes('원청 확인 대기'));
  // 진행 중 저장 (담당자만 필수)
  await items.nth(1).click();
  await dlg.waitFor();
  await dlg.getByRole('button', { name: '조치 진행 중', exact: true }).click();
  await dlg.getByLabel('조치 담당자').fill('팜 반 롱');
  await dlg.getByRole('button', { name: '저장', exact: true }).click();
  await dlg.waitFor({ state: 'detached', timeout: 5000 });
  d = await db(page);
  s = d.sessions.find((x) => x.id === sessionId);
  ok('진행 중 저장', s.hazards[1].fix?.status === 'IN_PROGRESS' && s.hazards[1].fix.assignee === '팜 반 롱');

  // 홈 → 미완료 조치 개수가 데이터와 일치
  await page.goto(URL + '#f-home');
  await page.waitForSelector('text=위험 조치 미완료');
  d = await db(page);
  const openCnt = d.sessions.filter((x) => x.siteId === 'site-seoul2' && x.status !== 'DRAFT').flatMap((x) => x.hazards).filter((h) => (h.fix?.status ?? 'TODO') !== 'DONE').length;
  const homeTxt = await page.locator('button', { hasText: '위험 조치 미완료' }).innerText();
  ok('홈 미완료 조치 수 = 데이터', homeTxt.includes(`${openCnt}건`), `${homeTxt.replace(/\n/g, ' ')} vs ${openCnt}`);
  await btn(page, '위험 조치 미완료').click();
  await page.waitForSelector('text=위험 조치 현황');
  ok('조치 현황 화면 목록 수', (await page.locator('.fix-item').count()) === openCnt);

  // 원청 관리자: 확인 대기 → 최종 확인 → 재확인 요청 / 조치 요청
  const adm = await ctx.newPage();
  watch(adm, 'admin');
  await adm.setViewportSize({ width: 1440, height: 900 });
  await adm.goto(URL + '#admin-fixes');
  await adm.waitForSelector('.adm-kpis.fix-kpis');
  await adm.getByRole('button', { name: /^확인 대기/ }).first().click();
  const row = adm.locator('tr', { hasText: `${sessionId} · #1` });
  ok('원청 화면에 반장 조치 반영', (await row.count()) === 1 && (await row.innerText()).includes('김정호'));
  await row.getByRole('button', { name: '완료 확인' }).click();
  await adm.getByRole('dialog').getByRole('button', { name: '최종 확인' }).click();
  d = await db(adm);
  s = d.sessions.find((x) => x.id === sessionId);
  ok('최종 확인 저장 (확인자·시각)', s.hazards[0].fix.reviewedAt > 0 && s.hazards[0].fix.reviewer === '최서연');
  await adm.getByRole('button', { name: /^최종 확인/ }).first().click();
  const row2 = adm.locator('tr', { hasText: `${sessionId} · #1` });
  await row2.getByRole('button', { name: '재확인 요청' }).click();
  const rc = adm.getByRole('dialog', { name: '재확인 요청' });
  await rc.getByRole('button', { name: '재확인 요청' }).click();
  ok('사유 없이 재확인 불가', (await rc.getByRole('alert').innerText()).includes('사유'));
  await rc.getByLabel('재확인 사유').fill('덮개 고정 상태 사진 추가 필요');
  await rc.getByRole('button', { name: '재확인 요청' }).click();
  await rc.waitFor({ state: 'detached' });
  d = await db(adm);
  s = d.sessions.find((x) => x.id === sessionId);
  ok('재확인 필요로 변경·확인 해제', s.hazards[0].fix.status === 'RECHECK' && !s.hazards[0].fix.reviewedAt && s.hazards[0].fix.recheckReason.includes('덮개'));
  await adm.getByRole('button', { name: /^조치 미완료/ }).first().click();
  const row3 = adm.locator('tr', { hasText: `${sessionId} · #3` });
  if (await row3.count()) {
    await row3.getByRole('button', { name: '조치 요청' }).click();
    await adm.getByRole('dialog').getByRole('button', { name: '조치 요청' }).click();
    d = await db(adm);
    s = d.sessions.find((x) => x.id === sessionId);
    ok('조치 요청 저장', s.hazards[2].fix?.requestedAt > 0 && s.hazards[2].fix.status === 'TODO');
  } else ok('조치 요청 저장', false, '#3 행 없음');

  // 반장 화면에 재확인 사유·원청 요청 반영 (같은 브라우저 저장소 동기화)
  await page.goto(URL + '#f-session-' + sessionId);
  await page.waitForSelector('text=위험 조치');
  const t0 = await page.locator('.fix-item').first().innerText();
  ok('반장에게 재확인 사유 표시', t0.includes('재확인 필요') && t0.includes('덮개 고정'));
  const t2 = await page.locator('.fix-item').nth(2).innerText();
  ok('반장에게 원청 조치 요청 표시', t2.includes('원청 조치 요청'));
  await adm.close();

  // 이전 버전 데이터 변환: 조치 정보가 없는 데모 세션에 예시 상태를 채우고, 사용자 교육은 그대로 둔다
  await page.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('sitetalk:db:v3'));
    delete d.fixSeeded;
    d.sessions.forEach((x) => x.seeded && x.hazards.forEach((h) => delete h.fix));
    localStorage.setItem('sitetalk:db:v3', JSON.stringify(d));
  });
  await page.reload();
  await page.waitForSelector('text=위험 조치');
  d = await db(page);
  const seeded = d.sessions.filter((x) => x.seeded).flatMap((x) => x.hazards);
  s = d.sessions.find((x) => x.id === sessionId);
  ok('기존 데이터 변환(데모 세션 조치 예시)', d.fixSeeded === true && seeded.some((h) => h.fix?.status === 'DONE') && seeded.some((h) => !h.fix));
  ok('변환 시 사용자 교육 조치 유지', s.hazards[0].fix?.status === 'RECHECK');
}

STAGE('3단계 · 오늘의 할 일 · 근로자 상세');
{
  // 실제 근로자 화면에서 영상 시청 후 퀴즈 전부 오답 → 재교육 필요
  const w = await ctx.newPage();
  watch(w, 'worker');
  await w.goto(qrText);
  await w.waitForSelector('.lang-btn');
  await w.locator('.lang-btn', { hasText: 'Tiếng Việt' }).click();
  await w.locator('button', { hasText: '팜 반 롱' }).click();
  await w.waitForSelector('text=Đào tạo an toàn hôm nay');
  await w.locator('.m-foot button').click();
  await w.waitForSelector('.player');
  await w.waitForTimeout(300);
  await w.locator('.player .center-play').click().catch(async () => w.locator('.player button[aria-label*="재생"]').first().click());
  await w.waitForSelector('.m-foot button:not([disabled])', { timeout: 20000 });
  await w.locator('.m-foot button').click();
  const quiz = (await db(w)).sessions.find((x) => x.id === sessionId).quiz;
  for (let i = 0; i < quiz.questions.length; i++) {
    await w.waitForSelector('.q-opt:not([disabled])');
    await w.locator('.q-opt').nth(quiz.questions[i].answer === 0 ? 1 : 0).click();
    await w.locator('.m-foot button').click();
    await w.waitForSelector('.fb.bad');
    await w.locator('.fb button').click();
    await w.getByRole('dialog').getByRole('button', { name: 'OK' }).click();
    await w.locator('.m-foot button').click();
  }
  await w.waitForSelector('.result-ic');
  let d = await db(w);
  const rec = d.records.find((r) => r.sessionId === sessionId && r.workerName === '팜 반 롱');
  ok('근로자 퀴즈 미통과 기록', rec?.status === 'RETRAIN', rec?.status);
  await w.close();

  // 반장 홈 오늘의 할 일 = 데이터
  await page.goto(URL + '#f-home');
  await page.waitForSelector('text=오늘의 할 일');
  d = await db(page);
  const s = d.sessions.find((x) => x.id === sessionId);
  const st = (wid) => d.records.find((r) => r.sessionId === sessionId && r.workerId === wid)?.status ?? 'NOT_STARTED';
  const notStarted = s.targets.filter((wid) => st(wid) === 'NOT_STARTED').length;
  const todo = async (k) => ((await page.locator(`[data-todo=${k}]`).count()) ? page.locator(`[data-todo=${k}]`).innerText() : '');
  ok('할 일: 교육 미참여 인원', (await todo('notstarted')).includes(`${notStarted}명`), `${(await todo('notstarted')).replace(/\n/g, ' ')} vs ${notStarted}`);
  const from7 = new Date(Date.now() - 6 * 864e5);
  const ymd7 = `${from7.getFullYear()}-${String(from7.getMonth() + 1).padStart(2, '0')}-${String(from7.getDate()).padStart(2, '0')}`;
  const recentIds = new Set(d.sessions.filter((x) => x.siteId === 'site-seoul2' && x.status !== 'DRAFT' && x.date >= ymd7).map((x) => x.id));
  const retrainN = d.records.filter((r) => recentIds.has(r.sessionId) && r.status === 'RETRAIN').length;
  ok('할 일: 재교육 필요 인원', (await todo('retrain')).includes(`${retrainN}명`), `${(await todo('retrain')).replace(/\n/g, ' ')} vs ${retrainN}`);
  ok('할 일: 오늘 교육 발송됨 → 미발송 항목 없음', (await page.locator('[data-todo=nosession]').count()) === 0);

  // 미참여 클릭 → 해당 교육의 미참여 근로자 목록
  await page.locator('[data-todo=notstarted]').click();
  await page.waitForSelector('text=근로자 이수 현황');
  ok('미참여 클릭 → 필터된 근로자 목록', (await page.locator('.rec-item').count()) === notStarted && (await page.locator('.chip.on').innerText()).includes('교육 전'));

  // 원청이 재교육 요청 → 반장 화면에 표시
  const adm = await ctx.newPage();
  watch(adm, 'admin');
  await adm.setViewportSize({ width: 1440, height: 900 });
  await adm.goto(URL + '#admin-risk');
  const rrow = adm.locator('tr', { hasText: '팜 반 롱' }).filter({ hasText: sessionId });
  await rrow.getByRole('button', { name: '재교육 요청' }).click();
  await adm.getByRole('dialog').getByRole('button', { name: '재교육 요청' }).click();
  d = await db(adm);
  ok('원청 재교육 요청 저장', d.records.find((r) => r.id === rec.id).retrainRequestedAt > 0);
  await adm.close();

  await page.goto(URL + '#f-home');
  await page.waitForSelector('[data-todo=retrain]');
  ok('할 일에 원청 요청 표시', (await todo('retrain')).includes('원청 요청'));
  await page.locator('[data-todo=retrain]').click();
  await page.waitForSelector('text=TBM 기록');
  const rrows = page.locator('.rec-row');
  ok('재교육 클릭 → 재교육 필요 목록 (같은 인원)', (await rrows.count()) === retrainN, `${await rrows.count()} vs ${retrainN}`);
  const mine = page.locator(`[data-rec="${rec.id}"]`);
  ok('목록에 원청 요청 배지', (await mine.innerText()).includes('원청 요청'));

  // 근로자 상세
  await mine.click();
  const wd = page.getByRole('dialog', { name: '팜 반 롱 상세 진행 현황' });
  await wd.waitFor();
  const wt = await wd.innerText();
  ok('상세: 단계별 기록', wt.includes('교육 링크 열람') && wt.includes('영상 시청 완료') && wt.includes('1회 응시'));
  ok('상세: 미통과 문항 표시', (await wd.locator('.wd-attempt li.ng').count()) === quiz.questions.length && wt.includes(quiz.questions[0].prompt.ko));
  ok('상세: 원청 요청 안내', wt.includes('재교육을 요청했습니다'));
  ok('상세: 서명·이수 미진행', (await wd.locator('.wd-steps li:not(.done)').count()) === 3);
  await wd.getByRole('button', { name: '닫기' }).click();

  // 교육 상세에서 근로자 행 클릭으로도 열림
  await page.goto(URL + '#f-session-' + sessionId);
  await page.waitForSelector('.rec-item');
  await page.locator(`.rec-item[data-worker="${rec.workerId}"]`).click();
  ok('교육 상세 → 근로자 상세 열림', await page.getByRole('dialog', { name: '팜 반 롱 상세 진행 현황' }).isVisible());
  await page.keyboard.press('Escape');
}

STAGE('4단계 · 원청 관리 지표 · 현장 비교 · 근로자 상세 · 내보내기');
{
  const { execFileSync } = await import('child_process');
  // 승인 대기 확인용으로 반장이 새 초안을 하나 만든다
  await page.goto(URL + '#f-home');
  await btn(page, '오늘의 안전교육 시작하기').click();
  await page.waitForSelector('text=작업 현장을 촬영해 주세요');
  const adm = await ctx.newPage();
  watch(adm, 'admin');
  await adm.setViewportSize({ width: 1440, height: 900 });
  await adm.goto(URL + '#admin');
  await adm.waitForSelector('.mgmt-kpis');
  let d = await db(adm);
  const ymdOf = (t) => { const x = new Date(t); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const from = ymdOf(Date.now() - 6 * 864e5), today = ymdOf(Date.now());
  const scoped = d.sessions.filter((x) => x.status !== 'DRAFT' && x.date >= from && x.date <= today);
  const tRows = scoped.flatMap((x) => x.targets.map((wid) => ({ s: x, wid, st: d.records.find((r) => r.sessionId === x.id && r.workerId === wid)?.status ?? 'NOT_STARTED' })));
  const fixOpen = scoped.flatMap((x) => x.hazards).filter((h) => (h.fix?.status ?? 'TODO') !== 'DONE').length;
  const nsWorkers = new Set(tRows.filter((t) => t.st === 'NOT_STARTED').map((t) => t.wid)).size;
  const drafts = d.sessions.filter((x) => x.status === 'DRAFT').length;
  const kv = async (k) => (await adm.locator(`[data-kpi="${k}"] .v`).innerText()).replace(/\s/g, '');
  ok('관리 지표: 위험 조치 미완료', (await kv('위험 조치 미완료')) === `${fixOpen}건`, `${await kv('위험 조치 미완료')} vs ${fixOpen}`);
  ok('관리 지표: 교육 미참여', (await kv('교육 미참여')) === `${nsWorkers}명`, `${await kv('교육 미참여')} vs ${nsWorkers}`);
  ok('관리 지표: 승인 대기', (await kv('승인 대기')) === `${drafts}건` && drafts >= 1, `${await kv('승인 대기')} vs ${drafts}`);
  ok('교육 대상 = 발송 교육 대상자 수', (await kv('교육 대상')) === `${tRows.length}명`, `${await kv('교육 대상')} vs ${tRows.length}`);

  // KPI 클릭 → 해당 목록, 개수 일치
  await adm.locator('[data-kpi="위험 조치 미완료"]').click();
  await adm.waitForSelector('[data-testid=fix-table]');
  ok('조치 미완료 클릭 → 위험 조치 목록', adm.url().endsWith('#admin-fixes-OPEN') && (await adm.locator('[data-testid=fix-table] tbody tr').count()) === fixOpen);
  await adm.goto(URL + '#admin');
  await adm.locator('[data-kpi="교육 미참여"]').click();
  await adm.waitForSelector('[data-testid=worker-table]');
  ok('미참여 클릭 → 근로자 목록', adm.url().endsWith('#admin-workers-NOT_STARTED') && (await adm.locator('[data-testid=worker-table] tbody tr').count()) === nsWorkers, `${await adm.locator('[data-testid=worker-table] tbody tr').count()}`);
  await adm.goto(URL + '#admin');
  await adm.locator('[data-kpi="승인 대기"]').click();
  await adm.waitForSelector('[data-testid=drafts]');
  ok('승인 대기 클릭 → 초안 목록', (await adm.locator('[data-testid=drafts] tbody tr').count()) === drafts);

  // 현장 비교: 행 클릭 → 현장 필터
  await adm.goto(URL + '#admin');
  await adm.waitForSelector('[data-testid=site-compare]');
  const cmp = adm.locator('[data-testid=site-compare] tbody tr');
  ok('현장 비교 3개 현장', (await cmp.count()) === 3);
  const inc = scoped.filter((x) => x.siteId === 'site-incheon');
  const incFix = inc.flatMap((x) => x.hazards);
  const incDone = incFix.filter((h) => h.fix?.status === 'DONE').length;
  const incTxt = await cmp.filter({ hasText: '인천' }).innerText();
  ok('현장 비교 조치 완료율 = 데이터', incTxt.includes(`(${incDone}/${incFix.length})`), incTxt.replace(/\s+/g, ' '));
  await cmp.filter({ hasText: '인천' }).click();
  ok('현장 비교 클릭 → 현장 필터', (await adm.locator('select[aria-label=현장]').inputValue()) === 'site-incheon');
  await adm.locator('select[aria-label=현장]').selectOption('all');

  // 근로자 상세 + 재교육 요청 (미요청 재교육 대상자)
  d = await db(adm);
  const target = d.records.find((r) => r.status === 'RETRAIN' && !r.retrainRequestedAt && scoped.some((x) => x.id === r.sessionId));
  if (target) {
    await adm.goto(URL + '#admin-workers-RETRAIN');
    await adm.locator(`[data-worker="${target.workerId}"]`).click();
    const md = adm.getByRole('dialog', { name: `${target.workerName} 근로자 상세` });
    await md.waitFor();
    const row = md.locator('tr', { hasText: target.sessionId });
    await row.getByRole('button', { name: '재교육 요청' }).click();
    await adm.getByRole('dialog', { name: /재교육을 요청할까요/ }).getByRole('button', { name: '재교육 요청' }).click();
    d = await db(adm);
    ok('근로자 상세에서 재교육 요청 저장', d.records.find((r) => r.id === target.id).retrainRequestedAt > 0);
    await md.locator('tr', { hasText: target.sessionId }).getByRole('button', { name: '진행 상세' }).click();
    const wd = adm.getByRole('dialog', { name: `${target.workerName} 상세 진행 현황` });
    ok('근로자 상세 → 진행 상세(퀴즈 기록)', (await wd.innerText()).includes('퀴즈 응시 기록'));
    await wd.getByRole('button', { name: '닫기' }).click();
  } else ok('근로자 상세에서 재교육 요청 저장', false, '미요청 재교육 대상 없음');

  // 내보내기: XLSX(위험 조치) · CSV(이수 현황)
  await adm.goto(URL + '#admin-reports');
  await adm.waitForSelector('[data-export=fixes]');
  let [dl] = await Promise.all([adm.waitForEvent('download'), adm.locator('[data-export=fixes]').click()]);
  const xlsx = '/tmp/st-fixes.xlsx';
  await dl.saveAs(xlsx);
  const py = `import openpyxl,sys\nwb=openpyxl.load_workbook(sys.argv[1]);ws=wb.active\nprint(ws.title, ws.max_row-1, ws['A1'].value, ws['H1'].value)`;
  const out = execFileSync('python3', ['-c', py, xlsx]).toString().trim();
  ok('XLSX 내보내기: 엑셀로 열림 · 행 수 = 조치 수', out === `위험 조치 현황 ${scoped.flatMap((x) => x.hazards).length} 현장 조치 상태` && /^SITETALK_Risk-Actions_all-sites_7d_\d{4}-\d\d-\d\d\.xlsx$/.test(dl.suggestedFilename()), out + ' / ' + dl.suggestedFilename());
  await adm.getByRole('button', { name: 'CSV' }).click();
  [dl] = await Promise.all([adm.waitForEvent('download'), adm.locator('[data-export=records]').click()]);
  await dl.saveAs('/tmp/st-records.csv');
  const { readFileSync } = await import('fs');
  const csv = readFileSync('/tmp/st-records.csv');
  const lines = csv.toString('utf8').trim().split('\r\n');
  ok('CSV 내보내기: BOM · 행 수 = 교육 대상자 수', csv[0] === 0xef && csv[1] === 0xbb && lines.length - 1 === tRows.length && lines[0].includes('원청 재교육 요청'), `${lines.length - 1} vs ${tRows.length}`);
  await adm.close();

  // 정리: 테스트용 초안 삭제
  await page.goto(URL + '#f-home');
  await page.getByRole('button', { name: '작성 중인 교육 삭제' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '삭제' }).click();
  await page.waitForSelector('text=오늘의 안전교육 시작하기');
}

STAGE('5단계 · 근로자 음성·자막 설정 · 해설 · 서명 확인 · 완료 내역');
{
  // 음성이 있는 기기를 흉내 내는 별도 기기(컨텍스트): speechSynthesis 목업으로 실제 호출 인자 확인
  const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctxB.addInitScript(() => {
    window.__ST_SPEED = 12;
    window.__spoken = [];
    const voices = [{ lang: 'vi-VN', name: 'Mock VI', default: false, localService: true, voiceURI: 'mock-vi' }, { lang: 'ko-KR', name: 'Mock KO', default: true, localService: true, voiceURI: 'mock-ko' }];
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { getVoices: () => voices, speak: (u) => window.__spoken.push({ text: u.text, rate: u.rate, lang: u.lang }), cancel() {}, addEventListener() {}, removeEventListener() {} } });
  });
  const w = await ctxB.newPage();
  watch(w, 'workerB');
  await w.goto(qrText);
  await w.locator('.lang-btn', { hasText: 'Tiếng Việt' }).click();
  await w.locator('button', { hasText: '응우옌 반 안' }).click();
  await w.waitForSelector('text=Đào tạo an toàn hôm nay');
  await w.locator('.m-foot button').click();
  await w.waitForSelector('.vp-prefs');
  ok('음성 설정 표시 · 시작 전 다시 듣기 비활성', await w.getByRole('button', { name: /Nghe lại câu này/ }).isDisabled());
  await w.getByRole('group', { name: '음성 속도' }).getByRole('button', { name: '1.2×' }).click();
  await w.getByRole('group', { name: '자막 크기' }).getByRole('button', { name: '아주 크게' }).click();
  const pref = await w.evaluate(() => JSON.parse(localStorage.getItem('sitetalk:wpref')));
  ok('설정 저장 (속도 1.2 · 자막 아주 크게)', pref.rate === 1.2 && pref.sub === 'xl');
  await w.evaluate(() => (window.__ST_SPEED = 1));
  await w.locator('.player .center-play').click();
  await w.waitForTimeout(600);
  await w.locator('.player button[aria-label=일시정지]').click();
  let sp = await w.evaluate(() => window.__spoken);
  ok('장면 음성 안내: 선택 속도로 재생', sp.length >= 1 && Math.abs(sp[0].rate - 1.2) < 0.001 && sp[0].lang === 'vi-VN', JSON.stringify(sp[0]));
  ok('자막 크기 적용', (await w.locator('.player .sub.sz-xl').count()) === 1);
  const subText = await w.locator('.player .sub p').innerText();
  await w.getByRole('button', { name: /Nghe lại câu này/ }).click();
  sp = await w.evaluate(() => window.__spoken);
  ok('이 문장 다시 듣기 = 현재 자막 문장', sp[sp.length - 1].text === subText && sp.length >= 2);
  ok('음성 있는 기기: 대체 안내 없음', (await w.locator('.vp-novoice').count()) === 0);
  await w.evaluate(() => (window.__ST_SPEED = 12));
  await w.locator('.player button[aria-label=재생]').click();
  await w.waitForSelector('.m-foot button:not([disabled])', { timeout: 20000 });
  await w.locator('.m-foot button').click();
  // 퀴즈: 1번 오답 → 정답·해설, 나머지 정답
  const quiz = (await db(w)).sessions.find((x) => x.id === sessionId).quiz;
  for (let i = 0; i < quiz.questions.length; i++) {
    await w.waitForSelector('.q-opt:not([disabled])');
    const q = quiz.questions[i];
    await w.locator('.q-opt').nth(i === 0 ? (q.answer === 0 ? 1 : 0) : q.answer).click();
    await w.locator('.m-foot button').click();
    if (i === 0) {
      const fb = await w.locator('.fb.bad').innerText();
      ok('오답: 정답 표시', fb.includes('Đáp án đúng') && fb.includes('정답'));
      ok('오답: 해설(현지어+한국어)', fb.includes(q.explain.vi) && fb.includes(q.explain.ko));
    }
    await w.locator('.m-foot button').click();
  }
  await w.waitForSelector('.result-ic.ok');
  ok('결과: 문항별 해설', (await w.locator('.q-review li').count()) === quiz.questions.length && (await w.locator('.q-review li.ng').count()) === 1);
  await w.locator('.m-foot button').click();
  // 서명: 의미 안내 → 확인 창 → 다시 쓰기 → 재서명 → 제출
  await w.waitForSelector('[data-sign-meaning]');
  ok('서명 의미 안내', (await w.locator('[data-sign-meaning]').innerText()).includes('퀴즈를 통과했으며'));
  const draw = async () => {
    const box = await w.locator('.sig-wrap canvas').boundingBox();
    await w.mouse.move(box.x + 30, box.y + 100);
    await w.mouse.down();
    for (let i = 0; i < 16; i++) await w.mouse.move(box.x + 30 + i * 16, box.y + 100 + Math.cos(i) * 40, { steps: 2 });
    await w.mouse.up();
  };
  await draw();
  await w.locator('.m-foot button').click();
  const cdlg = w.getByRole('dialog');
  ok('제출 전 확인 창 (서명 미리보기)', (await cdlg.locator('img.sign-preview').count()) === 1);
  let rec = (await db(w)).records.find((r) => r.sessionId === sessionId && r.workerName === '응우옌 반 안');
  ok('확인 전에는 저장 안 됨', !rec.signature);
  await cdlg.getByRole('button', { name: 'Viết lại' }).click();
  await w.locator('.m-foot button').click();
  ok('다시 쓰기 → 빈 서명 제출 차단', (await w.locator('.notice-danger').innerText()).includes('Vui lòng ký tên'));
  await draw();
  await w.locator('.m-foot button').click();
  await w.locator('[data-sign-confirm]').click();
  await w.waitForSelector('text=Bạn đã hoàn thành');
  rec = (await db(w)).records.find((r) => r.sessionId === sessionId && r.workerName === '응우옌 반 안');
  ok('서명 저장 · 이수 완료', rec.status === 'DONE' && rec.signature?.signedAt > 0);
  const done = await w.locator('section[aria-label="교육 이수 내역"]').innerText();
  ok('완료 내역: 시청·응시·서명·완료 시각', done.includes('영상 시청 완료') && done.includes('2회') === false && done.includes('1회') && done.includes('서명 시각') && done.includes(sessionId));
  await ctxB.close();

  // 음성이 없는 기기(이 테스트 브라우저 기본)에서는 솔직한 대체 안내
  const noVoices = await page.evaluate(() => (window.speechSynthesis?.getVoices?.() ?? []).length === 0);
  if (noVoices) {
    const w2 = await ctx.newPage();
    watch(w2, 'worker-novoice');
    await w2.goto(qrText);
    await w2.waitForSelector('.vp-novoice, .lang-btn, .m-foot');
    if (await w2.locator('.lang-btn').count()) {
      await w2.locator('.lang-btn', { hasText: 'Tiếng Việt' }).click();
      await w2.locator('button', { hasText: '팜 반 롱' }).click();
    }
    // 팜 반 롱은 3단계에서 미통과 → 결과 화면 등에서 영상 다시 보기로 이동
    if (await w2.getByRole('button', { name: /Xem lại video/ }).count()) await w2.getByRole('button', { name: /Xem lại video/ }).click();
    else if (await w2.locator('.m-foot button').count()) await w2.locator('.m-foot button').first().click();
    await w2.waitForSelector('.player', { timeout: 8000 }).catch(() => {});
    await w2.waitForTimeout(1800);
    const nv = (await w2.locator('.vp-novoice').count()) ? await w2.locator('.vp-novoice').innerText() : '';
    ok('음성 없는 기기: 자막 대체 안내 · 다시 듣기 비활성', nv.includes('Thiết bị này không có giọng đọc') && (await w2.getByRole('button', { name: /Nghe lại câu này/ }).isDisabled()), nv);
    await w2.close();
  } else ok('음성 없는 기기 대체 안내 (이 브라우저에 음성이 있어 생략)', true);
}

STAGE('6단계 · QR 크게 보기 · PNG 저장 · 링크 유효기간 · 재발급');
{
  const { execFileSync } = await import('child_process');
  await page.goto(URL + '#f-share-' + sessionId);
  await page.waitForSelector('[data-link-exp]');
  const expTxt = await page.locator('[data-link-exp]').innerText();
  let d = await db(page);
  let s = d.sessions.find((x) => x.id === sessionId);
  // 규칙: 교육 당일 23:59, 단 승인 후 최소 3시간
  const ap = s.approval.approvedAt;
  const eod = new Date(ap); eod.setHours(23, 59, 59, 999);
  const want = Math.max(eod.getTime(), ap + 3 * 3600e3);
  const hm = (t) => { const x = new Date(t); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
  ok('승인 시 유효기간·차수 저장 (당일 23:59 · 최소 3시간)', s.linkVersion === 1 && s.linkExpiresAt === want, `${new Date(s.linkExpiresAt).toString()} vs ${new Date(want).toString()}`);
  ok('유효기간 표시', expTxt.includes(`${hm(want)}까지`) && expTxt.includes('남음'), expTxt);
  ok('링크에 유효기간·차수 포함', qrText.split('-').length >= 13);
  await page.getByRole('button', { name: '크게 보기', exact: true }).click();
  const big = page.getByRole('dialog', { name: 'QR 크게 보기' });
  const bw = await big.locator('svg[data-qr]').evaluate((e) => e.getBoundingClientRect().width);
  ok('QR 크게 보기', bw >= 270, `${Math.round(bw)}px`);
  await big.getByRole('button', { name: '닫기' }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PNG 저장' }).first().click()]);
  await dl.saveAs('/tmp/st-qr.png');
  const info = execFileSync('python3', ['-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]);print(im.format,im.size[0],im.size[1])', '/tmp/st-qr.png']).toString().trim();
  ok('QR PNG 저장 (이미지 파일)', /^PNG \d{3,4} \d{3,4}$/.test(info) && dl.suggestedFilename() === `SITETALK_QR_${sessionId}_v1.png`, info + ' ' + dl.suggestedFilename());

  // 같은 기기: 유효한 링크는 열림
  const w = await ctx.newPage();
  watch(w, 'worker-link');
  await w.goto(qrText);
  await w.waitForSelector('.lang-btn, .m-foot, .result-ic, .player');
  ok('유효한 링크 열림', (await w.locator('text=교육 링크가 만료되었습니다').count()) === 0);

  // 만료: 유효기간을 지난 시각으로 바꿔 확인 (저장 데이터 직접 변경 후 새로고침)
  await page.waitForTimeout(400);
  await page.evaluate((id) => {
    const d = JSON.parse(localStorage.getItem('sitetalk:db:v3'));
    d.sessions.find((x) => x.id === id).linkExpiresAt = Date.now() - 60000;
    localStorage.setItem('sitetalk:db:v3', JSON.stringify(d));
  }, sessionId);
  await page.reload();
  await page.waitForSelector('[data-link-exp]');
  ok('반장 화면: 만료 표시 · QR 비활성', (await page.locator('[data-link-exp]').innerText()).includes('만료됨') && (await page.getByRole('button', { name: '크게 보기', exact: true }).isDisabled()));
  // 스냅샷 링크에 담긴 만료 시각도 과거로 바꾼 링크
  const parts = qrText.split('-');
  parts[parts.length - 2] = Math.floor((Date.now() - 120000) / 60000).toString(36);
  const expiredLink = parts.join('-');
  await w.goto(expiredLink);
  await w.reload();
  await w.waitForSelector('text=교육 링크가 만료되었습니다');
  ok('근로자: 만료 링크 차단', (await w.locator('.m-foot button').count()) === 0);

  // 재발급 → 새 링크 열림, 이전 링크 차단
  await page.getByRole('button', { name: '링크 재발급' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '재발급' }).click();
  await page.waitForTimeout(300);
  d = await db(page);
  s = d.sessions.find((x) => x.id === sessionId);
  ok('재발급 저장 (차수 2 · 24시간)', s.linkVersion === 2 && Math.abs(s.linkExpiresAt - Date.now() - 24 * 3600e3) < 120e3);
  const newLink = await page.locator('svg[data-qr]').first().getAttribute('data-qr');
  ok('재발급 후 QR 변경', newLink !== qrText && (await page.locator('[data-link-exp]').innerText()).includes('재발급 1회'));
  await w.goto(qrText);
  await w.reload();
  await w.waitForSelector('text=새 링크로 바뀐 교육입니다');
  ok('근로자: 재발급 이전 링크 차단 (같은 기기)', (await w.locator('.m-foot button').count()) === 0);
  await w.goto(newLink);
  await w.reload();
  await w.waitForSelector('.lang-btn, .m-foot, .result-ic, .player');
  ok('근로자: 새 링크 열림', (await w.locator('text=새 링크로 바뀐 교육입니다').count()) === 0 && (await w.locator('text=교육 링크가 만료되었습니다').count()) === 0);
  await w.close();

  // 다른 기기(서버 없음): 링크 안의 만료 시각은 지켜짐, 재발급 차단은 서버가 있어야 함 (화면 안내와 일치)
  const ctxC = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const c = await ctxC.newPage();
  watch(c, 'other-device');
  await c.goto(expiredLink);
  await c.waitForSelector('text=교육 링크가 만료되었습니다');
  ok('다른 기기: 만료 링크 차단', true);
  await c.goto(qrText);
  await c.reload();
  await c.waitForSelector('.lang-btn', { timeout: 8000 }).catch(() => {});
  ok('다른 기기(서버 없음): 재발급 이전 링크는 만료 전까지 열림 — 안내 문구와 일치', (await c.locator('.lang-btn').count()) > 0 && (await page.locator('text=서버 없이 다른 기기에서 열면 만료 시각까지는 열림').count()) === 1);
  await ctxC.close();
  // 첫 화면 '근로자로 교육 참여하기': 새 데모 데이터(어제 교육만 있음)에서는 만료 링크로 보내지 않는다
  const ctxE = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctxE.addInitScript(() => { window.__ST_SPEED = 12; });
  const e = await ctxE.newPage();
  watch(e, 'entry');
  await e.goto(URL + '#start');
  await e.waitForSelector('[data-entry-worker]');
  ok('첫 화면: 유효 링크 없으면 만료 안내', (await e.getAttribute('[data-entry-worker]', 'data-entry-worker')) === 'expired' && (await e.locator('[data-entry-worker]').innerText()).includes('링크가 만료됨'));
  await e.locator('[data-entry-worker]').click();
  await e.waitForSelector('[data-link-exp]');
  ok('첫 화면 → 반장 QR 화면(만료 상태)', (await e.locator('[data-link-exp]').innerText()).includes('만료'));
  await e.getByRole('button', { name: '링크 재발급' }).click();
  await e.getByRole('dialog').getByRole('button', { name: '재발급' }).click();
  await e.waitForTimeout(300);
  await e.goto(URL + '#start');
  await e.waitForSelector('[data-entry-worker="open"]');
  await e.locator('[data-entry-worker]').click();
  await e.waitForSelector('.lang-btn', { timeout: 8000 }).catch(() => {});
  ok('재발급 후 첫 화면 → 근로자 교육 열림', (await e.locator('.lang-btn').count()) > 0);
  await ctxE.close();
}

STAGE('7단계 · 데모 알림함 (기록에서 계산 · 실제 발송 안 됨)');
{
  const bell = async (p) => Number(await p.getAttribute('[data-notice-bell]', 'data-notice-bell'));
  // 새 데모 데이터: 예시 기록은 읽은 것으로 보고 0건에서 시작
  const ctxF = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const fp = await ctxF.newPage();
  watch(fp, 'fresh');
  await fp.goto(URL + '#f-home');
  await fp.waitForSelector('[data-notice-bell]');
  ok('새 데모 데이터: 안 읽은 알림 0건', (await bell(fp)) === 0);
  await fp.locator('[data-notice-bell]').click();
  await fp.waitForSelector('.notice-center');
  await fp.getByRole('button', { name: /^전체/ }).click();
  ok('예시 기록도 알림함에서 조회됨', (await fp.locator('.notice-item').count()) > 0 && (await fp.locator('.notice-item[data-unread="1"]').count()) === 0);
  await ctxF.close();

  // 앞 단계에서 원청이 한 일(재교육 요청·조치 요청·재확인 요청·최종 확인)이 반장 알림으로 계산됨
  await page.goto(URL + '#f-home');
  await page.reload();
  await page.waitForSelector('[data-notice-bell]');
  const n0 = await bell(page);
  ok('반장 알림 개수(원청 요청 반영)', n0 >= 4, String(n0));
  await page.locator('[data-notice-bell]').click();
  await page.waitForSelector('[data-testid=notice-list]');
  const body = await page.locator('.notice-center').innerText();
  ok('데모 알림함 · 실제 발송 안 됨 안내', body.includes('실제 발송 안 됨') && body.includes('어디로도 발송되지 않습니다'));
  ok('안 읽은 알림 수 = 목록', (await page.locator('.notice-item[data-unread="1"]').count()) === n0);
  ok('재교육 요청 알림 (팜 반 롱)', (await page.locator('[data-notice=retrain]', { hasText: '팜 반 롱' }).count()) >= 1);
  ok('재확인 요청 알림 (사유 포함)', (await page.locator('[data-notice=fix-recheck]', { hasText: '덮개 고정' }).count()) === 1);
  ok('원청 조치 요청 · 최종 확인 알림', (await page.locator('[data-notice=fix-request]', { hasText: sessionId }).count()) >= 1 && (await page.locator('[data-notice=fix-confirm]', { hasText: sessionId }).count()) >= 1);
  ok('외부 채널 미발송 표시', (await page.locator('[data-notice=retrain]').first().innerText()).includes('문자·푸시 실제 발송 안 됨'));

  // 알림 하나 열기 → 관련 화면 이동 + 읽음 저장
  await page.locator('[data-notice=fix-recheck][data-unread="1"]').first().click();
  await page.waitForSelector('text=위험 조치 현황');
  ok('알림 클릭 → 재확인 필요 조치 목록', page.url().endsWith('#f-fixes-RECHECK') && (await page.locator('.chip.on').innerText()).includes('재확인'));
  let d = await db(page);
  ok('개별 읽음 저장', (d.noticeRead ?? []).some((id) => id.startsWith(`fx:${sessionId}:`)));
  await page.goto(URL + '#f-home');
  await page.waitForSelector('[data-notice-bell]');
  ok('읽은 만큼 개수 감소', (await bell(page)) === n0 - 1);

  // 원청이 지금 조치를 다시 요청 → 반장 알림 +1 (같은 저장소, 새로고침 없이)
  const adm = await ctx.newPage();
  watch(adm, 'admin');
  await adm.setViewportSize({ width: 1440, height: 900 });
  await adm.goto(URL + '#admin-fixes-OPEN');
  await adm.waitForSelector('[data-testid=fix-table]');
  await adm.locator('tr', { hasText: `${sessionId} · #3` }).getByRole('button', { name: /다시 요청|조치 요청/ }).click();
  await adm.getByRole('dialog').getByRole('button', { name: '조치 요청' }).click();
  await page.waitForTimeout(500);
  ok('원청 요청 즉시 반장 알림 +1', (await bell(page)) === n0, `${await bell(page)} vs ${n0}`);

  // 관리자 알림함: 반장 조치 완료·교육 발송·링크 재발급
  await adm.goto(URL + '#admin-notices');
  await adm.waitForSelector('.notice-center');
  await adm.getByRole('button', { name: /^전체/ }).click();
  const at = await adm.locator('.notice-center').innerText();
  ok('관리자 메뉴 · 제목에 실제 발송 안 됨', (await adm.locator('.adm-top h1').innerText()).includes('실제 발송 안 됨'));
  ok('교육 발송 알림 (문자·알림톡 미발송 명시)', (await adm.locator('[data-notice=sent]', { hasText: sessionId }).innerText()).includes('문자·알림톡은 보내지 않았고'));
  ok('링크 재발급 알림', (await adm.locator('[data-notice=reissue]', { hasText: sessionId }).count()) === 1);
  ok('반장 조치 완료 알림', (await adm.locator('[data-notice=fix-done]', { hasText: sessionId }).count()) >= 1);
  ok('현장명 표시', at.includes('서울 제2'));
  const aUn = await adm.locator('.notice-item[data-unread="1"]').count();
  const side = adm.locator('[data-admin-unread]');
  ok('사이드 메뉴 안 읽음 수 = 목록', aUn > 0 && Number(await side.getAttribute('data-admin-unread')) === aUn, String(aUn));
  await adm.getByRole('button', { name: '모두 읽음' }).click();
  await adm.waitForTimeout(300);
  d = await db(adm);
  ok('모두 읽음 저장 · 표시 해제', d.noticeSeen?.admin > 0 && (await adm.locator('.notice-item[data-unread="1"]').count()) === 0 && (await side.count()) === 0);
  ok('반장 알림은 그대로 (역할별 읽음)', (await bell(page)) === n0);
  // 기간 필터 적용: '오늘'이면 오늘 알림만
  await adm.getByRole('button', { name: '오늘', exact: true }).click();
  await adm.waitForTimeout(200);
  const todayStr = await adm.evaluate(() => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; });
  const stamps = await adm.locator('.notice-item').evaluateAll((els) => els.map((e) => e.querySelector('.t-xs')?.textContent ?? ''));
  ok('기간 필터(오늘) 적용', stamps.length > 0 && stamps.every((t) => t.startsWith(todayStr)) && (await adm.locator('.notice-center').innerText()).includes('오늘 · 최신순'), `${stamps.length}건`);
  await adm.getByRole('button', { name: '최근 7일', exact: true }).click();
  // 관리자 알림 클릭 → 해당 화면
  await adm.locator('[data-notice=fix-done]', { hasText: sessionId }).first().click();
  await adm.waitForSelector('[data-testid=fix-table]');
  ok('관리자 알림 클릭 → 위험 조치 관리', adm.url().includes('#admin-fixes'));
  await adm.close();
}

STAGE('8단계 · 첫 화면 안내 · 통합 검색·필터·정렬');
{
  const localYmd = (p, off = 0) => p.evaluate((o) => { const d = new Date(Date.now() + o * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, off);
  // 첫 화면: 3단계 흐름 · 데이터 기준 현황 · 시연 순서
  await page.goto(URL + '#start');
  await page.waitForSelector('[data-entry-status]');
  ok('첫 화면 3단계 흐름', (await page.locator('[data-flow-step]').count()) === 3 && (await page.locator('[data-flow-step="2"]').innerText()).includes('QR'));
  let d = await db(page);
  const today = await localYmd(page);
  const todays = d.sessions.filter((s) => s.status === 'DISTRIBUTED' && s.date === today);
  const tIds = new Set(todays.map((s) => s.id));
  const tTargets = todays.reduce((a, s) => a + s.targets.length, 0);
  const tDone = d.records.filter((r) => tIds.has(r.sessionId) && r.status === 'DONE').length;
  const fixOpen = d.sessions.filter((s) => s.status !== 'DRAFT').flatMap((s) => s.hazards).filter((h) => (h.fix?.status ?? 'TODO') !== 'DONE').length;
  const est = (await page.locator('[data-entry-status]').innerText()).replace(/\s+/g, ' ');
  ok('첫 화면 현황 = 저장 데이터', est.includes(`오늘 발송 교육 ${todays.length}건`) && est.includes(`오늘 이수 ${tDone}/${tTargets}명`) && est.includes(`미완료 위험 조치 ${fixOpen}건`), est);
  await page.locator('.entry-howto summary').click();
  ok('시연 순서 펼치기', (await page.locator('.entry-howto li').count()) === 4 && (await page.locator('.entry-howto').innerText()).includes('실제로') === false && (await page.locator('.entry-howto').innerText()).includes('연결되어 있지 않습니다'));

  // 반장 TBM 기록: 띄어쓰기 무시 검색 · 정렬
  await page.goto(URL + '#f-records');
  await page.waitForSelector('[data-testid=records-tools]');
  await page.locator('[data-testid=records-tools] [data-list-search]').fill('팜반롱');
  await page.waitForTimeout(150);
  const from7 = await localYmd(page, -6);
  const expRec = d.sessions.filter((s) => s.siteId === 'site-seoul2' && s.status !== 'DRAFT' && s.date >= from7 && d.records.some((r) => r.sessionId === s.id && r.workerName === '팜 반 롱')).map((s) => s.id).sort();
  const gotRec = (await page.locator('[data-rec-session]').evaluateAll((els) => els.map((e) => e.getAttribute('data-rec-session')))).sort();
  ok('TBM 기록: "팜반롱" = "팜 반 롱" 검색', expRec.length > 0 && JSON.stringify(expRec) === JSON.stringify(gotRec), `${gotRec.length}건`);
  await page.locator('[data-testid=records-tools] button[aria-label="검색어 지우기"]').click();
  ok('검색어 지우기', (await page.locator('[data-testid=records-tools] [data-list-search]').inputValue()) === '');
  await page.locator('[data-testid=records-tools] [data-list-sort]').selectOption('rate');
  await page.waitForTimeout(150);
  const rates = await page.locator('[data-rec-session] .t-num').evaluateAll((els) => els.map((e) => { const [a, b] = e.textContent.split('/').map(Number); return b ? a / b : 0; }));
  ok('TBM 기록: 이수율 낮은 순 정렬', rates.length > 1 && rates.every((v, i) => i === 0 || rates[i - 1] <= v), rates.map((x) => x.toFixed(2)).join(','));

  // 반장 위험 조치: 검색(숨은 교육 ID 포함) · 정렬
  await page.goto(URL + '#f-fixes-ALL');
  await page.waitForSelector('[data-testid=ffix-tools]');
  await page.locator('[data-testid=ffix-tools] [data-list-search]').fill(sessionId.toLowerCase());
  await page.waitForTimeout(150);
  const s0 = d.sessions.find((x) => x.id === sessionId);
  const gotF = await page.locator('.fix-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-fix')));
  ok('반장 조치: 교육 ID(소문자) 검색', gotF.length === s0.hazards.length && gotF.every((x) => x.startsWith(sessionId + '#')), gotF.join(','));
  await page.locator('[data-testid=ffix-tools] [data-list-sort]').selectOption('recent');
  await page.waitForTimeout(150);
  const expFirst = s0.hazards.map((h, i) => [i + 1, h.fix?.updatedAt || s0.createdAt]).sort((a, b) => b[1] - a[1])[0][0];
  ok('반장 조치: 최근 변경순', (await page.locator('.fix-item').first().getAttribute('data-fix')) === `${sessionId}#${expFirst}`);

  // 관리자
  const adm = await ctx.newPage();
  watch(adm, 'admin');
  await adm.setViewportSize({ width: 1440, height: 900 });
  await adm.goto(URL + '#admin-fixes-ALL');
  await adm.waitForSelector('[data-testid=fix-tools]');
  await adm.locator('[data-testid=fix-tools] [data-list-search]').fill(sessionId.toLowerCase());
  await adm.waitForTimeout(150);
  const aF = await adm.locator('[data-fix-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-fix-row')));
  ok('관리자 조치: 교육 ID 검색', aF.length === s0.hazards.length && aF.every((x) => x.startsWith(sessionId + '#')));
  await adm.locator('[data-testid=fix-tools] [data-list-sort]').selectOption('recent');
  await adm.waitForTimeout(150);
  ok('관리자 조치: 최근 변경순', (await adm.locator('[data-fix-row]').first().getAttribute('data-fix-row')) === `${sessionId}#${expFirst}`);
  await adm.locator('[data-testid=fix-tools] [data-list-search]').fill('없는검색어zz');
  ok('관리자 조치: 결과 없음 표시', (await adm.locator('[data-fix-row]').count()) === 0);

  // 미이해 근로자: 요청 여부 필터 · 점수 정렬 · 검색
  await adm.goto(URL + '#admin-risk');
  await adm.waitForSelector('[data-testid=risk-tools]');
  await adm.locator('.adm-top .seg button', { hasText: '최근 30일' }).click();
  await adm.waitForTimeout(200);
  const allN = await adm.locator('[data-risk-row]').count();
  await adm.locator('[data-testid=risk-tools] .chip', { hasText: '요청 전' }).click();
  const todoN = await adm.locator('[data-risk-row]').count();
  await adm.locator('[data-testid=risk-tools] .chip', { hasText: '요청함' }).click();
  const doneN = await adm.locator('[data-risk-row]').count();
  ok('미이해: 요청 전 + 요청함 = 전체', allN > 0 && todoN + doneN === allN && doneN >= 1, `${todoN}+${doneN}=${allN}`);
  await adm.locator('[data-testid=risk-tools] .chip', { hasText: '전체' }).click();
  await adm.locator('[data-testid=risk-tools] [data-list-sort]').selectOption('score');
  const scores = await adm.locator('[data-risk-row]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-score'))));
  ok('미이해: 점수 낮은 순', scores.every((v, i) => i === 0 || scores[i - 1] <= v), scores.join(','));
  await adm.locator('[data-testid=risk-tools] [data-list-search]').fill('팜반롱');
  const pr = await adm.locator('[data-risk-row]').allInnerTexts();
  ok('미이해: 이름 검색(띄어쓰기 무시)', pr.length >= 1 && pr.every((t) => t.includes('팜 반 롱')));

  // 리포트: 소문자 ID 검색 · 현장명 검색 · 이수율 정렬
  await adm.goto(URL + '#admin-reports');
  await adm.waitForSelector('[data-testid=report-tools]');
  await adm.locator('[data-testid=report-tools] [data-list-search]').fill(sessionId.toLowerCase());
  await adm.waitForTimeout(150);
  ok('리포트: 소문자 교육 ID 검색', (await adm.locator('[data-session-row]').count()) === 1 && (await adm.locator(`[data-session-row="${sessionId}"]`).count()) === 1);
  await adm.locator('[data-testid=report-tools] [data-list-search]').fill('인천');
  await adm.waitForTimeout(150);
  const inc = await adm.locator('[data-session-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-session-row')));
  d = await db(adm);
  ok('리포트: 현장명 검색', inc.length > 0 && inc.every((id) => d.sessions.find((x) => x.id === id)?.siteId === 'site-incheon'));
  await adm.locator('[data-testid=report-tools] [data-list-search]').fill('');
  await adm.locator('[data-testid=report-tools] [data-list-sort]').selectOption('rate');
  await adm.waitForTimeout(150);
  const ids = await adm.locator('[data-session-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-session-row')));
  const rr = ids.map((id) => { const s = d.sessions.find((x) => x.id === id); return s.targets.length ? d.records.filter((r) => r.sessionId === id && r.status === 'DONE').length / s.targets.length : 0; });
  ok('리포트: 이수율 낮은 순', rr.length > 1 && rr.every((v, i) => i === 0 || rr[i - 1] <= v + 1e-9));

  // 근로자 관리: 띄어쓰기 무시
  await adm.goto(URL + '#admin-workers');
  await adm.waitForSelector('[data-testid=worker-table]');
  await adm.getByLabel('근로자 검색').fill('팜반롱');
  await adm.waitForTimeout(150);
  ok('근로자 관리: 이름 검색(띄어쓰기 무시)', (await adm.locator('[data-worker]').count()) === 1 && (await adm.locator('[data-worker]').innerText()).includes('팜 반 롱'));

  // 알림함: 종류 필터 · 검색
  await adm.goto(URL + '#admin-notices');
  await adm.waitForSelector('[data-testid=notice-tools]');
  await adm.getByRole('button', { name: /^전체/ }).click();
  await adm.locator('[data-testid=notice-tools] [data-list-sort]').selectOption('sent');
  await adm.waitForTimeout(150);
  const kinds = await adm.locator('.notice-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-notice')));
  ok('알림함: 종류 필터', kinds.length > 0 && kinds.every((k) => k === 'sent'));
  await adm.locator('[data-testid=notice-tools] [data-list-search]').fill(sessionId.toLowerCase());
  await adm.waitForTimeout(150);
  ok('알림함: 검색', (await adm.locator('.notice-item').count()) === 1 && (await adm.locator('.notice-item').innerText()).includes(sessionId));
  await adm.close();
}

// __STAGES__

// ── 요약
const fails = results.filter((r) => !r[1]);
console.log(`\nRESULT ${results.length - fails.length}/${results.length} passed`);
if (fails.length) console.log('FAILED:\n' + fails.map((f) => ' - ' + f[0] + ' ' + f[2]).join('\n'));
console.log('ERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
process.exit(fails.length || errors.length ? 1 : 0);
