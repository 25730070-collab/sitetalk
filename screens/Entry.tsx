import React, { useEffect, useRef } from 'react';
import { LuHardHat, LuSmartphone, LuMonitor, LuArrowRight, LuColumns3, LuInfo } from 'react-icons/lu';
import { useDB } from '../store';
import { Badge, RouterProvider, SyncDot, useRouter } from '../ui/kit';
import { Screen } from '../App';
import { workerParam } from '../lib/link';

export function EntryScreen() {
  const { nav } = useRouter();
  const db = useDB();
  const latest = db.sessions.filter((s) => s.status === 'DISTRIBUTED' && s.siteId === 'site-seoul2').sort((a, b) => (b.distributedAt ?? 0) - (a.distributedAt ?? 0))[0];
  return (
    <div className="entry">
      <div className="demo-bar" role="note">
        <span className="tag">DEMO</span>
        <span className="grow ellipsis">시연용 데모 모드 · 데모 데이터 사용 · 실제 로그인·문자 발송·AI 영상 생성 미연동</span>
        <SyncDot />
      </div>
      <div className="entry-in">
        <div className="col gap-16">
          <div className="row gap-8">
            <span className="logo-dot" style={{ width: 32, height: 32, borderRadius: 9 }} />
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
          <button className="role" onClick={() => (latest ? nav('w', workerParam(latest)) : nav('w', 'none'))}>
            <span className="ic" style={{ background: 'var(--orange-t)' }}>
              <LuSmartphone size={26} />
            </span>
            <span className="grow col gap-4">
              <b style={{ fontSize: 18 }}>근로자로 교육 참여하기</b>
              <span className="t-sm t-gray">{latest ? `최근 발송된 교육 · ${latest.title} (${latest.id})` : '발송된 교육이 없습니다 — 반장 앱에서 먼저 승인하세요'}</span>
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
      <p className="t-xs t-gray" style={{ textAlign: 'center', padding: '0 16px 20px' }}>
        25730052 박지원 · 25730070 맹연주 · 25730084 김민서 · SITETALK 시연용 데모
      </p>
    </div>
  );
}

/** 발표용: 반장 앱·근로자 웹·관리자 대시보드를 한 화면에 나란히 */
export function SplitScreen() {
  const { nav } = useRouter();
  return (
    <div className="split">
      <div className="split-top">
        <span className="logo-dot" />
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
        <div className="split-col">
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
