// 30초 교육 영상 '시뮬레이션' 플레이어 — 일러스트 장면 + 자막 + (기기에 음성이 있으면) 음성 안내.
// 실제 생성 영상 파일이 아니며 화면에 'AI 생성 영상(시뮬레이션)'으로 표시한다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LuPause, LuPlay, LuRotateCcw, LuVolume2, LuVolumeX, LuCaptions, LuCaptionsOff, LuRepeat } from 'react-icons/lu';
import type { ForeignLang, Lang, TBMSession } from '../types';
import { UI, langInfo, lineText, t as tt, workType, floorLabel } from '../data/library';
import { Scene } from './Art';
import { Flag } from './kit';

const fmt = (s: number) => `0:${String(Math.floor(s)).padStart(2, '0')}`;

function voiceFor(lang: Lang) {
  try {
    const tag = langInfo(lang).tts.toLowerCase();
    const vs = window.speechSynthesis?.getVoices?.() ?? [];
    return vs.find((v) => v.lang.toLowerCase() === tag) ?? vs.find((v) => v.lang.toLowerCase().startsWith(tag.slice(0, 2)));
  } catch {
    return undefined;
  }
}

// 근로자 기기별 보기·듣기 설정 (이 기기 브라우저에만 저장)
type Rate = 0.8 | 1 | 1.2;
type SubSize = 'm' | 'l' | 'xl';
const PREF_KEY = 'sitetalk:wpref';
function loadPref(): { rate: Rate; sub: SubSize } {
  try {
    const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    return { rate: [0.8, 1, 1.2].includes(p.rate) ? p.rate : 1, sub: ['m', 'l', 'xl'].includes(p.sub) ? p.sub : 'm' };
  } catch {
    return { rate: 1, sub: 'm' };
  }
}
function savePref(p: { rate: Rate; sub: SubSize }) {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(p));
  } catch {
    /* 저장 불가 환경: 이번 화면에서만 적용 */
  }
}
/** 음성 안내 가능 여부: 기기에 음성합성이 없거나 해당 언어 음성이 없으면 솔직하게 자막 안내로 대체 */
type VoiceState = 'checking' | 'ok' | 'none' | 'unsupported';
function useVoiceState(lang: Lang, enabled: boolean): VoiceState {
  const [st, setSt] = useState<VoiceState>('checking');
  useEffect(() => {
    if (!enabled) return;
    let synth: SpeechSynthesis | undefined;
    try {
      synth = window.speechSynthesis;
    } catch {
      synth = undefined;
    }
    if (!synth || typeof window.SpeechSynthesisUtterance === 'undefined') {
      setSt('unsupported');
      return;
    }
    const check = () => setSt(voiceFor(lang) ? 'ok' : 'none');
    if ((synth.getVoices?.() ?? []).length) {
      check();
      return;
    }
    setSt('checking');
    const on = () => check();
    try {
      synth.addEventListener?.('voiceschanged', on);
    } catch {
      /* ignore */
    }
    const tmo = setTimeout(check, 1500); // 음성 목록이 끝내 오지 않으면 '없음'으로 판단
    return () => {
      clearTimeout(tmo);
      try {
        synth?.removeEventListener?.('voiceschanged', on);
      } catch {
        /* ignore */
      }
    };
  }, [lang, enabled]);
  return st;
}

export interface PlayerHandle {
  seek: (sec: number, play?: boolean) => void;
}

export const VideoPlayer = React.forwardRef<PlayerHandle, {
  session: TBMSession;
  lang: Lang;
  langs?: ForeignLang[];
  onLangChange?: (l: ForeignLang) => void;
  restrictSeek?: boolean;
  tts?: boolean;
  compact?: boolean;
  startAt?: number;
  stopAt?: number;
  autoPlay?: boolean;
  onStart?: () => void;
  onComplete?: () => void;
  doneSlot?: React.ReactNode;
  /** 근로자 화면: 음성 속도 · 자막 크기 · 문장 다시 듣기 설정 표시 */
  prefs?: boolean;
}>(function VideoPlayer({ session, lang, langs, onLangChange, restrictSeek, tts = true, compact, startAt = 0, stopAt, autoPlay, onStart, onComplete, doneSlot, prefs }, ref) {
  const scenes = session.video.scenes;
  const dur = session.video.durationSec || 30;
  const [t, setT] = useState(startAt);
  const [playing, setPlaying] = useState(false);
  const [started, setStarted] = useState(startAt > 0);
  const [muted, setMuted] = useState(false);
  const [vol, setVol] = useState(0.9);
  const [subs, setSubs] = useState(true);
  const [ended, setEnded] = useState(false);
  const [noVoice, setNoVoice] = useState(false);
  const [pref, setPref] = useState(loadPref);
  const voice = useVoiceState(lang, tts);
  const updPref = (p: Partial<typeof pref>) => {
    const n = { ...pref, ...p };
    setPref(n);
    savePref(n);
  };
  const maxRef = useRef(startAt);
  const tRef = useRef(startAt);
  const lastScene = useRef<string>('');
  const raf = useRef(0);
  const box = useRef<HTMLDivElement>(null);

  React.useImperativeHandle(ref, () => ({
    seek: (sec, play) => {
      tRef.current = sec;
      setT(sec);
      setEnded(false);
      if (play) start();
    },
  }));

  const scene = useMemo(() => scenes.find((s) => t >= s.start && t < s.end) ?? scenes[scenes.length - 1], [t, scenes]);
  const text = scene ? lineText(scene.ref, lang) : '';
  const ko = scene && lang !== 'ko' ? lineText(scene.ref, 'ko') : '';

  // 장면이 바뀔 때 음성 안내
  useEffect(() => {
    if (!playing || !scene || lastScene.current === scene.id) return;
    lastScene.current = scene.id;
    if (!tts || muted) return;
    speak(text);
  }, [scene?.id, playing]); // eslint-disable-line

  function speak(line: string) {
    try {
      const synth = window.speechSynthesis;
      if (!synth) {
        setNoVoice(true);
        return false;
      }
      const v = voiceFor(lang);
      if (!v) {
        setNoVoice(true);
        return false;
      }
      synth.cancel();
      const u = new SpeechSynthesisUtterance(line);
      try {
        u.voice = v;
      } catch {
        /* 일부 브라우저는 voice 지정 불가 — lang으로 대체 */
      }
      u.lang = v.lang;
      u.volume = vol;
      u.rate = pref.rate;
      synth.speak(u);
      return true;
    } catch {
      setNoVoice(true);
      return false;
    }
  }

  useEffect(() => () => {
    cancelAnimationFrame(raf.current);
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!playing) {
      cancelAnimationFrame(raf.current);
      return;
    }
    let last = performance.now();
    const tick = (now: number) => {
      const speed = (globalThis as any).__ST_SPEED || 1;
      const nt = Math.min(dur, tRef.current + ((now - last) / 1000) * speed);
      last = now;
      tRef.current = nt;
      maxRef.current = Math.max(maxRef.current, nt);
      setT(nt);
      const limit = stopAt ?? dur;
      if (nt >= limit) {
        setPlaying(false);
        if (limit >= dur) {
          setEnded(true);
          onComplete?.();
        }
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [playing]); // eslint-disable-line

  useEffect(() => {
    if (autoPlay) start();
  }, []); // eslint-disable-line

  function start() {
    if (tRef.current >= dur - 0.05) {
      tRef.current = 0;
      setT(0);
    }
    lastScene.current = '';
    setEnded(false);
    if (!started) {
      setStarted(true);
      onStart?.();
    }
    setPlaying(true);
  }
  const toggle = () => {
    if (playing) {
      setPlaying(false);
      try {
        window.speechSynthesis?.cancel();
      } catch {
        /* ignore */
      }
    } else start();
  };
  const seekTo = (sec: number) => {
    const lim = restrictSeek ? maxRef.current : dur;
    const v = Math.max(0, Math.min(sec, lim, dur));
    tRef.current = v;
    lastScene.current = '';
    setT(v);
    setEnded(false);
  };
  const onTrack = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seekTo(((e.clientX - r.left) / r.width) * dur);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'k') {
      e.preventDefault();
      toggle();
    } else if (e.key === 'ArrowRight') seekTo(tRef.current + 5);
    else if (e.key === 'ArrowLeft') seekTo(tRef.current - 5);
  };
  const wt = workType(session.workType);
  const label = scene?.kind === 'HAZARD' ? tt(UI.hazards, lang) : scene?.kind === 'ACTION' ? tt(UI.actions, lang) : '';

  return (
    <div className="col gap-8">
      <div className={`player ${compact ? 'compact' : ''}`} ref={box} tabIndex={0} onKeyDown={onKey} aria-label="30초 안전교육 영상 (시뮬레이션). 스페이스바로 재생/일시정지">
        <div className="scene scene-anim" key={scene?.id}>
          <Scene id={scene?.art ?? 'open'} />
        </div>
        <div className="ai-tag" aria-hidden>
          <span>AI 생성 영상 · 시뮬레이션</span>
          <span>{langInfo(lang).native}</span>
        </div>
        {scene?.kind === 'OPEN' && (
          <div style={{ position: 'absolute', left: 20, right: 20, top: '52%', zIndex: 3, textAlign: 'center' }}>
            <div style={{ color: '#F5A623', fontWeight: 800, fontSize: 13, letterSpacing: '.04em' }}>SITETALK</div>
            <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.3, marginTop: 4 }}>{tt(UI.todayEdu, lang)}</div>
            <div style={{ fontSize: 15, opacity: 0.85, marginTop: 4 }}>
              {tt(wt.name, lang)}
              {session.floor ? ` · ${floorLabel(session.floor, lang)}` : ''}
            </div>
          </div>
        )}
        {label && (
          <div style={{ position: 'absolute', top: 40, left: 10, zIndex: 3 }}>
            <span className="badge" style={{ background: scene?.kind === 'HAZARD' ? '#E24B3B' : '#249B69', color: '#fff', height: 28, fontSize: 13 }}>
              {scene?.kind === 'HAZARD' ? '⚠ ' : '✓ '}
              {label}
            </span>
          </div>
        )}
        {subs && started && text && (
          <div className={`sub sz-${pref.sub}`} aria-live="polite">
            <p lang={langInfo(lang).tts}>{text}</p>
            {ko && (
              <span className="ko">
                <span>{ko}</span>
              </span>
            )}
          </div>
        )}
        {!started && (
          <button className="center-play" onClick={start} aria-label="영상 재생">
            <span>
              <LuPlay size={34} />
            </span>
          </button>
        )}
        {ended && doneSlot && <div className="done-ov">{doneSlot}</div>}
        <div className="ctrl">
          <div
            className="track"
            onClick={onTrack}
            role="slider"
            aria-label="재생 위치"
            aria-valuemin={0}
            aria-valuemax={dur}
            aria-valuenow={Math.round(t)}
            tabIndex={-1}
          >
            <div className="rail" />
            {restrictSeek && <div className="max" style={{ width: `${(maxRef.current / dur) * 100}%` }} />}
            <div className="fill" style={{ width: `${(t / dur) * 100}%` }} />
            <div className="knob" style={{ left: `${(t / dur) * 100}%` }} />
          </div>
          <div className="row">
            <button onClick={toggle} aria-label={playing ? '일시정지' : '재생'}>
              {playing ? <LuPause size={20} /> : t >= dur - 0.05 ? <LuRotateCcw size={20} /> : <LuPlay size={20} />}
            </button>
            <span className="t-xs t-num" style={{ minWidth: 72 }}>
              {fmt(t)} / {fmt(dur)}
            </span>
            <span className="grow" />
            <button onClick={() => setMuted((m) => !m)} aria-label={muted ? '음소거 해제' : '음소거'} aria-pressed={!muted}>
              {muted ? <LuVolumeX size={20} /> : <LuVolume2 size={20} />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={muted ? 0 : vol}
              onChange={(e) => {
                setVol(Number(e.target.value));
                setMuted(Number(e.target.value) === 0);
              }}
              aria-label="음량"
              className="vol"
              style={{ width: 60, accentColor: '#F5A623' }}
            />
            <button onClick={() => setSubs((s) => !s)} aria-label="자막 켜기/끄기" aria-pressed={subs}>
              {subs ? <LuCaptions size={20} /> : <LuCaptionsOff size={20} />}
            </button>
          </div>
        </div>
      </div>
      {langs && onLangChange && langs.length > 1 && (
        <div className="row wrap gap-4" role="group" aria-label="영상 언어 변경">
          {langs.map((l) => (
            <button key={l} className={`chip ${l === lang ? 'on' : ''}`} style={{ minHeight: 36, padding: '0 10px' }} onClick={() => onLangChange(l)} aria-pressed={l === lang}>
              <Flag lang={l} small /> {langInfo(l).name}
            </button>
          ))}
        </div>
      )}
      {prefs && (
        <div className="vp-prefs" role="group" aria-label="보기·듣기 설정">
          <button className="btn btn-line btn-sm" disabled={!tts || voice !== 'ok' || !text || !started} onClick={() => speak(text)} aria-label={`${tt(UI.listenAgain, lang)} (이 문장 다시 듣기)`}>
            <LuRepeat size={16} /> {tt(UI.listenAgain, lang)}
          </button>
          <div className="vp-pref">
            <span className="t-xs t-gray">{tt(UI.voiceSpeed, lang)}</span>
            <div className="seg" role="group" aria-label="음성 속도">
              {([0.8, 1, 1.2] as Rate[]).map((r) => (
                <button key={r} aria-pressed={pref.rate === r} onClick={() => updPref({ rate: r })} disabled={!tts || voice !== 'ok'}>
                  {r}×
                </button>
              ))}
            </div>
          </div>
          <div className="vp-pref">
            <span className="t-xs t-gray">{tt(UI.subSize, lang)}</span>
            <div className="seg" role="group" aria-label="자막 크기">
              {(['m', 'l', 'xl'] as SubSize[]).map((z, i) => (
                <button key={z} aria-pressed={pref.sub === z} onClick={() => updPref({ sub: z })} aria-label={['보통', '크게', '아주 크게'][i]}>
                  <span style={{ fontSize: [13, 16, 19][i], fontWeight: 700 }}>가</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {tts && !muted && (noVoice || voice === 'none' || voice === 'unsupported') && (
        <p className="t-xs t-gray vp-novoice" role="note">
          {tt(UI.noVoice, lang)}
          {lang !== 'ko' && ` · 이 기기에 ${langInfo(lang).name} 음성이 없어 자막으로 안내합니다.`}
          {voice === 'unsupported' && ' (이 브라우저는 음성 합성을 지원하지 않습니다)'}
        </p>
      )}
    </div>
  );
});
