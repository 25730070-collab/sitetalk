// 데모 알림함 (반장 앱 · 관리자 대시보드 공용)
// 저장된 기록에서 계산한 알림만 보여 주며, 문자·카카오 알림톡·푸시는 실제로 발송하지 않는다.
import React, { useMemo, useState } from 'react';
import { LuBell, LuBellOff, LuCheckCheck, LuInfo } from 'react-icons/lu';
import { markNoticesRead, useDB } from '../store';
import { Badge, Empty, MHead, useRouter } from '../ui/kit';
import type { NoticeRole } from '../types';
import { NOTICE_KIND_LABEL, NOTICE_TONE, isUnread, noticesFor, unreadCount, type Notice, type NoticeKind } from '../services/notices';
import { fmtDateTime } from '../lib/util';
import { SearchInput, SortSelect, matchQ } from '../ui/ListTools';
import { ForemanShell } from './foreman/Main';

const FOREMAN_SITE = 'site-seoul2';

export function useNotices(role: NoticeRole, siteId?: string, from?: number) {
  const db = useDB();
  const list = useMemo(() => noticesFor(db, role, { siteId, from }), [db, role, siteId, from]);
  return { list, unread: unreadCount(db, role, list) };
}

/** 알림 아이콘 + 안 읽은 개수 */
export function NoticeBell({ role, siteId, onClick, dark }: { role: NoticeRole; siteId?: string; onClick: () => void; dark?: boolean }) {
  const { unread } = useNotices(role, siteId);
  return (
    <button className={`btn btn-icon notice-bell ${dark ? 'dark' : 'btn-ghost'}`} data-notice-bell={unread} onClick={onClick} aria-label={unread ? `알림 ${unread}건 안 읽음` : '알림함'}>
      <LuBell size={22} />
      {unread > 0 && <span className="notice-dot">{unread > 99 ? '99+' : unread}</span>}
    </button>
  );
}

export function NoticeCenter({ role, siteId, from, periodLabel = '최근 7일' }: { role: NoticeRole; siteId?: string; from?: number; periodLabel?: string }) {
  const db = useDB();
  const { nav } = useRouter();
  const { list, unread } = useNotices(role, siteId, from);
  const [only, setOnly] = useState<'ALL' | 'UNREAD'>(unread ? 'UNREAD' : 'ALL');
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | NoticeKind>('all');
  const kinds = Array.from(new Set(list.map((n) => n.kind)));
  const shown = list.filter((n) => (only === 'ALL' || isUnread(db, role, n)) && (kind === 'all' || n.kind === kind) && matchQ(q, n.title, n.body, n.siteName));
  const open = (n: Notice) => {
    markNoticesRead(role, [n.id]);
    nav(n.to.name, n.to.param);
  };
  return (
    <div className="col gap-12 notice-center">
      <div className="notice notice-info" data-notice-demo>
        <LuInfo size={18} />
        <span>
          <b>데모 알림함 · 실제 발송 안 됨</b> — SITETALK 안에서 생긴 기록(재교육 요청, 위험 조치 요청·확인, 교육 발송, 링크 재발급, 퀴즈 결과)을 모아 보여 줍니다. 문자·카카오 알림톡·푸시는 연동되지 않아 어디로도 발송되지 않습니다.
        </span>
      </div>
      <div className="row wrap gap-8" style={{ alignItems: 'center' }}>
        <div className="row gap-4" role="group" aria-label="알림 필터">
          <button className={`chip ${only === 'ALL' ? 'on' : ''}`} style={{ minHeight: 36, fontSize: 13 }} aria-pressed={only === 'ALL'} onClick={() => setOnly('ALL')}>
            전체 {list.length}
          </button>
          <button className={`chip ${only === 'UNREAD' ? 'on' : ''}`} style={{ minHeight: 36, fontSize: 13 }} aria-pressed={only === 'UNREAD'} onClick={() => setOnly('UNREAD')}>
            안 읽음 {unread}
          </button>
        </div>
        <span className="grow" />
        <button className="btn btn-line btn-sm" disabled={!unread} onClick={() => markNoticesRead(role)}>
          <LuCheckCheck size={16} /> 모두 읽음
        </button>
      </div>
      <div className="list-tools" data-testid="notice-tools">
        <SearchInput value={q} onChange={setQ} placeholder="이름·교육 ID·위험 요소 검색" label="알림 검색" />
        <SortSelect value={kind} onChange={setKind} label="알림 종류" options={[['all', '모든 종류'] as ['all', string], ...kinds.map((k) => [k, NOTICE_KIND_LABEL[k]] as [NoticeKind, string])]} />
      </div>
      <p className="t-xs t-gray">
        {periodLabel} · 최신순 · {shown.length}건 · 항목을 누르면 관련 화면으로 이동합니다.
      </p>
      {shown.length === 0 ? (
        <Empty icon={<LuBellOff size={26} />} title={q || kind !== 'all' ? '조건에 맞는 알림이 없습니다' : only === 'UNREAD' ? '안 읽은 알림이 없습니다' : `${periodLabel} 동안 알림이 없습니다`} />
      ) : (
        <ul className="notice-list" data-testid="notice-list">
          {shown.map((n) => {
            const un = isUnread(db, role, n);
            return (
              <li key={n.id}>
                <button className={`notice-item ${un ? 'unread' : ''}`} data-notice={n.kind} data-unread={un ? '1' : '0'} onClick={() => open(n)}>
                  <span className="row gap-6 wrap" style={{ alignItems: 'center' }}>
                    {un && <span className="unread-dot" aria-label="안 읽음" />}
                    <Badge tone={NOTICE_TONE[n.kind]}>{NOTICE_KIND_LABEL[n.kind]}</Badge>
                    <span className="t-xs t-gray">
                      {fmtDateTime(n.at)}
                      {role === 'admin' ? ` · ${n.siteName}` : ''}
                    </span>
                  </span>
                  <b className="t-body">{n.title}</b>
                  <span className="t-sm t-ink2">{n.body}</span>
                  <span className="t-xs t-gray">앱 안 알림함 기록 · {n.external} 실제 발송 안 됨</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function ForemanNotices() {
  const { back } = useRouter();
  return (
    <ForemanShell nav="home" head={<MHead title="알림함" onBack={() => back({ name: 'f-home' })} />}>
      <div className="m-body">
        <NoticeCenter role="foreman" siteId={FOREMAN_SITE} />
      </div>
    </ForemanShell>
  );
}
