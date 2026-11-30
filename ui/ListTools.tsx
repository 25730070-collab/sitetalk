// 목록 공통 검색 · 정렬 도구 (반장 앱 · 관리자 대시보드 · 알림함에서 같은 방식으로 쓴다)
import React from 'react';
import { LuSearch, LuX } from 'react-icons/lu';

/** 검색 비교용: 대소문자·띄어쓰기 무시 ('팜반롱' = '팜 반 롱', 'tbm-26' = 'TBM-26') */
export const norm = (s: string) => s.toLowerCase().replace(/\s+/g, '');
export const matchQ = (q: string, ...fields: (string | number | undefined | null)[]) => {
  const n = norm(q);
  return !n || fields.some((f) => f !== undefined && f !== null && norm(String(f)).includes(n));
};

export function SearchInput({ value, onChange, placeholder, label, width }: { value: string; onChange: (v: string) => void; placeholder: string; label: string; width?: number }) {
  return (
    <div className="list-search" style={width ? { width } : undefined}>
      <LuSearch size={16} className="ic" aria-hidden />
      <input className="input" type="search" data-list-search value={value} placeholder={placeholder} aria-label={label} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" className="clear" onClick={() => onChange('')} aria-label="검색어 지우기">
          <LuX size={16} />
        </button>
      )}
    </div>
  );
}

export function SortSelect<K extends string>({ value, onChange, options, label = '정렬' }: { value: K; onChange: (k: K) => void; options: [K, string][]; label?: string }) {
  return (
    <select className="select list-sort" data-list-sort value={value} onChange={(e) => onChange(e.target.value as K)} aria-label={label}>
      {options.map(([k, l]) => (
        <option key={k} value={k}>
          {l}
        </option>
      ))}
    </select>
  );
}
