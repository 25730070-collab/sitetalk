import React, { useEffect, useRef } from 'react';
import { LuHardHat, LuSmartphone, LuMonitor, LuArrowRight, LuColumns3, LuInfo, LuCamera, LuQrCode, LuClipboardCheck } from 'react-icons/lu';
import { ymd } from '../lib/util';
import { fixRows, fixSummary } from '../services/fix';
import { useDB } from '../store';
import { Badge, RouterProvider, SyncDot, useRouter } from '../ui/kit';
import { Screen } from '../App';
import { checkLink, workerParam } from '../lib/link';
import { LogoMark } from '../ui/Logo';

export function EntryScreen() {
  const { nav } = useRouter();
  const db = useDB();
  const sent = db.sessions.filter((s) => s.status === 'DISTRIBUTED' && s.siteId === 'site-seoul2').sort((a, b) => (b.distributedAt ?? 0) - (a.distributedAt ?? 0));
  // 링크가 아직 유효한 교육을 먼저 연다. 모두 만료됐다면(예: 어제 교육만 있음) 반장 QR 화면으로 보내 재발급하게 한다
  const latest = sent.find((s) => checkLink(s).ok);
  const expired = !latest ? sent[0] : undefined;
  return (
    <div className="entry">
      <div className="demo-bar" role="note">
        <span className="tag">DEMO</span>
        <span className="grow">시연용 데모 · 실제 로그인·문자 발송·AI 영상 생성 미연동</span>
        <SyncDot />
      </div>
      <div className="entry-in">
        <div className="col gap-16">
          <div className="row gap-8">
            <LogoMark size={34} />
            <b style={{ fontSize: 22, letterSpacing: '-0.02em' }}>SITETALK</b>
            <Badge tone="demo">DEMO</Badge>
          </div>
          <h1 className="hero">
            오늘의 위험을,
            <br />
            모두가 이해할 수 있도록.
          </h1>
          <p className="t-body t-ink2" style={{ fontSize: 17 }}>
            현장 사진 한 장으로 시작하는 AI 안전교육
          </p>
          <div className="notice notice-info" style={{ maxWidth: 520 }}>
            <LuInfo size={18} />
            <span>시연을 위해 로그인 없이 역할을 고릅니다. 위험 분석·번역·영상은 데모용 예시 데이터이며 화면에 그렇게 표시됩니다.</span>
          </div>
        </div>
        <div className="col gap-12">
          <button className="role primary" onClick={() => nav('f-home')}>
            <span className="ic">
              <LuHardHat size={26} />
            </span>
            <span className="grow col gap-4">
              <b style={{ fontSize: 18 }}>반장으로 시작하기</b>
              <span className="t-sm" style={{ opacity: 0.8 }}>
                김정호 반장 · 서울 제2건설 현장
              </span>
            </span>
            <LuArrowRight size={20} />
          </button>
          <button className="role" data-entry-worker={latest ? 'open' : expired ? 'expired' : 'none'} onClick={() => (latest ? nav('w', workerParam(latest)) : expired ? nav('f-share', expired.id) : nav('w', 'none'))}>
            <span className="ic" style={{ background: 'var(--orange-t)' }}>
              <LuSmartphone size={26} />
            </span>
            <span className="grow col gap-4">
              <b style={{ fontSize: 18 }}>근로자로 교육 참여하기</b>
              <span className="t-sm t-gray">
                {latest
                  ? `최근 발송된 교육 · ${latest.title} (${latest.id})`
                  : expired
                    ? `최근 교육(${expired.id}) 링크가 만료됨 — 눌러서 반장 QR 화면에서 재발급 후 참여`
                    : '발송된 교육이 없습니다 — 반장 앱에서 먼저 승인하세요'}
              </span>
            </span>
            <LuArrowRight size={20} />
          </button>
          <button className="role" onClick={() => nav('admin')}>
            <span className="ic" style={{ background: 'var(--muted)' }}>
              <LuMonitor size={26} />
            </span>
            <span className="grow col gap-4">
              <b style={{ fontSize: 18 }}>관리자 대시보드</b>
              <span className="t-sm t-gray">최서연 · 원청 안전관리자 (PC 화면)</span>
            </span>
            <LuArrowRight size={20} />
          </button>
          <button className="btn btn-line btn-md" onClick={() => nav('split')}>
            <LuColumns3 size={18} /> 발표용 동시 시연 화면 (반장 · 근로자 · 관리자)
          </button>
        </div>
      </div>
      <EntryGuide />
      <p className="t-xs t-gray" style={{ textAlign: 'center', padding: '0 16px 20px' }}>
        25730052 박지원 · 25730070 맹연주 · 25730084 김민서 · SITETALK 시연용 데모
      </p>
    </div>
  );
}

/** 첫 화면 아래: 3단계 흐름 · 현재 데모 데이터 현황 · 처음 시연하는 순서 */
function EntryGuide() {
  const db = useDB();
  const today = ymd();
  const todays = db.sessions.filter((s) => s.status === 'DISTRIBUTED' && s.date === today);
  const ids = new Set(todays.map((s) => s.id));
  const targets = todays.reduce((a, s) => a + s.targets.length, 0);
  const done = db.records.filter((r) => ids.has(r.sessionId) && r.status === 'DONE').length;
  const fix = fixSummary(fixRows(db, db.sessions.filter((s) => s.status !== 'DRAFT')));
  const steps = [
    { n: 1, icon: <LuCamera size={22} />, who: '반장 · 휴대폰', title: '사진 한 장으로 교육 만들기', desc: '현장 사진 → 위험 요소 제안(데모 예시) → 반장이 직접 확인·수정 → 언어 선택·영상 확인 → 최종 승인' },
    { n: 2, icon: <LuQrCode size={22} />, who: '외국인 근로자 · 휴대폰', title: 'QR로 모국어 교육 받기', desc: 'QR·링크 접속 → 모국어 자막·음성 영상 → 이해 확인 퀴즈(해설 포함) → 서명으로 이수 확인' },
    { n: 3, icon: <LuClipboardCheck size={22} />, who: '원청 안전관리자 · PC', title: '현장 전체를 한눈에 관리', desc: '이수 현황·미이해 근로자 재교육 요청 → 위험 조치 완료 확인 → 리포트 Excel·CSV 내보내기' },
  ];
  return (
    <section className="entry-guide" aria-label="SITETALK 사용 흐름">
      <div className="entry-flow">
        {steps.map((st) => (
          <div key={st.n} className="flow-card" data-flow-step={st.n}>
            <div className="row gap-8" style={{ alignItems: 'center' }}>
              <span className="flow-n">{st.n}</span>
              <span className="flow-ic">{st.icon}</span>
              <span className="t-xs t-gray">{st.who}</span>
            </div>
            <b style={{ fontSize: 16 }}>{st.title}</b>
            <span className="t-sm t-ink2">{st.desc}</span>
          </div>
        ))}
      </div>
      <div className="entry-status" data-entry-status aria-label="현재 데모 데이터 현황">
        <span className="t-xs t-gray">현재 데모 데이터 기준 (이 기기 저장소)</span>
        <span>
          오늘 발송 교육 <b>{todays.length}</b>건
        </span>
        <span>
          오늘 이수 <b>{done}</b>/{targets}명
        </span>
        <span>
          미완료 위험 조치 <b>{fix.open}</b>건
        </span>
      </div>
      <details className="entry-howto">
        <summary>처음 시연하는 순서 보기</summary>
        <ol>
          <li>
            <b>반장으로 시작하기</b> → 오늘의 안전교육 시작하기 → 데모 현장 이미지 사용 → 위험 분석 결과 확인 → 언어·영상 → 최종 승인 및 발송
          </li>
          <li>
            발송 화면에서 <b>근로자 화면 (시연)</b>을 누르거나, 이 화면의 <b>근로자로 교육 참여하기</b>로 들어가 언어 선택 → 영상 → 퀴즈 → 서명
          </li>
          <li>
            <b>관리자 대시보드</b>에서 이수율·미이해 근로자·위험 조치를 확인하고 재교육·조치를 요청 → 반장 앱 홈의 할 일·알림함에 반영
          </li>
          <li>
            발표할 때는 <b>발표용 동시 시연 화면</b>에서 세 화면이 같은 교육 ID로 함께 바뀌는 것을 보여 주세요.
          </li>
        </ol>
        <p className="t-xs t-gray">
          위험 분석·번역·영상은 데모 예시이고, 로그인·문자·알림톡 발송과 서버 DB는 연결되어 있지 않습니다. 기록은 이 브라우저에 저장됩니다.
        </p>
      </details>
    </section>
  );
}

/** 발표용: 반장 앱·근로자 웹·관리자 대시보드를 한 화면에 나란히 */
export function SplitScreen() {
  const { nav } = useRouter();
  return (
    <div className="split">
      <div className="split-top">
        <LogoMark size={24} />
        <b>SITETALK 동시 시연</b>
        <Badge tone="demo">DEMO</Badge>
        <span className="grow t-sm" style={{ opacity: 0.8 }}>
          세 화면이 같은 교육 ID로 연결되어 실시간 반영됩니다
        </span>
        <button className="btn btn-sm" style={{ background: '#3b3731', color: '#fff' }} onClick={() => nav('start')}>
          시연 메뉴
        </button>
      </div>
      <div className="split-in">
        <div className="split-col">
          <span className="lbl">① 반장 앱 (모바일)</span>
          <RouterProvider initial={{ name: 'f-home' }} sync={false}>
            <Screen />
          </RouterProvider>
        </div>
        <div className="split-col">
          <span className="lbl">② 외국인 근로자 웹 (모바일)</span>
          <RouterProvider initial={{ name: 'w', param: 'wait' }} sync={false}>
            <WorkerFollower />
          </RouterProvider>
        </div>
        <div className="split-col admin">
          <span className="lbl">③ 원청 관리자 대시보드 (PC)</span>
          <div className="adm-frame">
            <RouterProvider initial={{ name: 'admin' }} sync={false}>
              <Screen />
            </RouterProvider>
          </div>
        </div>
      </div>
    </div>
  );
}

/** 동시 시연의 근로자 칸: 반장이 새 교육을 승인하면 자동으로 그 교육의 근로자 화면을 연다 */
function WorkerFollower() {
  const db = useDB();
  const { nav, route } = useRouter();
  const latest = db.sessions.filter((s) => s.status === 'DISTRIBUTED' && !s.seeded).sort((a, b) => (b.distributedAt ?? 0) - (a.distributedAt ?? 0))[0];
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (latest && seen.current !== latest.id) {
      seen.current = latest.id;
      nav('w', workerParam(latest), { replace: true });
    }
  }, [latest?.id]); // eslint-disable-line
  if (route.param === 'wait')
    return (
      <div className="m-app">
        <div className="m-scroll">
          <div className="m-body" style={{ height: '100%', justifyContent: 'center' }}>
            <div className="empty">
              <span className="ic">
                <LuSmartphone size={26} />
              </span>
              <h2 className="t-h3" style={{ color: 'var(--ink)' }}>
                근로자 화면 대기 중
              </h2>
              <p className="t-sm">반장 앱에서 교육을 최종 승인하면 이 칸에 근로자 교육 화면이 자동으로 열립니다.</p>
            </div>
          </div>
        </div>
      </div>
    );
  return <Screen />;
}
