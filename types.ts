// SITETALK 데이터 모델 — 마스터 프롬프트의 15개 모델을 그대로 타입으로 정의한다.

export type Lang = 'ko' | 'vi' | 'zh' | 'km' | 'ne' | 'uz';
export type ForeignLang = Exclude<Lang, 'ko'>;
export type Tr = Partial<Record<Lang, string>> & { ko: string };

export type HazardType = 'FALL' | 'ENTRAPMENT' | 'CRUSHING';
export type Severity = 'HIGH' | 'MEDIUM' | 'LOW';
export type WorkTypeId = 'SCAFFOLD' | 'HEIGHT' | 'MATERIAL' | 'FORKLIFT' | 'EXCAVATION' | 'REBAR' | 'OTHER';

export interface BBox { x: number; y: number; width: number; height: number } // 0~1 정규화

export interface User {
  id: string;
  name: string;
  role: 'FOREMAN' | 'ADMIN';
  title: string;
  siteId?: string;
  company: string;
}

export interface Site {
  id: string;
  name: string;
  address: string;
  company: string;
  foremanName: string;
  isDemoPrimary?: boolean;
}

export interface Worker {
  id: string;
  name: string;
  lang: ForeignLang;
  nationality: string;
  siteId: string;
  trade: string;
  phone: string; // 마스킹된 번호
}

export interface SitePhoto {
  id: string;
  src: string; // dataURL 또는 'demo:scaffold'
  name: string;
  size: number;
  width?: number;
  height?: number;
  createdAt: number;
}

export type HazardSource = 'DEMO_AI' | 'CLAUDE' | 'MANUAL';

export interface Hazard {
  id: string;
  type: HazardType;
  where: string;
  severity: Severity;
  confidence: number | null;
  evidence: string;
  bbox: BBox | null;
  photoIndex: number;
  actionIds: string[];
  source: HazardSource;
  templateId?: string;
  edited?: boolean;
  /** 반장 현장 확인(검토) 시각 — 없으면 '검토 전'. AI 제안과 사람이 확인한 결과를 구분하기 위함 */
  reviewedAt?: number;
  reviewedBy?: string;
  /** 위험 조치 추적 — 없으면 '조치 전'으로 본다 (기존 데이터 호환) */
  fix?: HazardFix;
}

/** 위험 조치 상태: 조치 전 → 조치 진행 중 → 조치 완료 (원청 확인 시 최종 확인) / 재확인 필요 */
export type FixStatus = 'TODO' | 'IN_PROGRESS' | 'DONE' | 'RECHECK';
export interface FixLog {
  at: number;
  by: string;
  text: string;
  /** 기록 종류(알림 계산용). 예전 기록에는 없어서 text로 추정한다 */
  kind?: 'save' | 'request' | 'confirm' | 'recheck';
  status?: FixStatus;
}
export interface HazardFix {
  status: FixStatus;
  assignee?: string; // 조치 담당자
  note?: string; // 조치 내용
  photo?: string; // 조치 완료 사진 (압축 dataURL 또는 'demo:fix' / 'omitted')
  doneAt?: number; // 조치 완료 시각
  requestedAt?: number; // 원청 조치 요청 시각
  reviewer?: string; // 최종 확인자 (원청)
  reviewedAt?: number; // 최종 확인 시각
  recheckReason?: string;
  log: FixLog[];
  updatedAt: number;
}

export type SceneKey = string;

export interface SafetyAction {
  id: string; // 예: FALL-01
  hazardType: HazardType;
  label: string; // 짧은 한국어 라벨
  text: Tr; // 검증 문장(번역 포함)
  scene: SceneKey;
  basis: string; // 근거 기준
}

export interface ScriptLine {
  id: string;
  ref: string; // 'work:SCAFFOLD' | 'hazard:<templateId>' | 'action:FALL-01'
  ko: string;
}

export interface EducationScript {
  version: number;
  work: ScriptLine;
  hazards: ScriptLine[];
  actions: ScriptLine[];
  memo: string; // 반장 현장 메모(한국어 원문)
  memoTr: Partial<Record<Lang, string>>;
  memoTrSource: 'NONE' | 'CLAUDE';
  generatedAt: number;
  editedAt?: number;
}

export interface Translation {
  lang: ForeignLang;
  status: 'SAMPLE' | 'PARTIAL';
  needsReview: boolean;
  generatedAt: number;
}

export type SceneKind = 'OPEN' | 'HAZARD' | 'ACTION' | 'CLOSE';

export interface VideoScene {
  id: string;
  kind: SceneKind;
  start: number;
  end: number;
  art: SceneKey;
  ref: string; // 자막 문장 참조
  actionId?: string;
}

export interface EducationVideo {
  status: 'NONE' | 'GENERATING' | 'READY';
  durationSec: number;
  scenes: VideoScene[];
  simulated: true;
  generatedAt?: number;
}

export interface QuizQuestion {
  id: string;
  kind: 'PICTURE' | 'OX';
  prompt: Tr;
  options: { art?: SceneKey; label?: Tr }[];
  answer: number;
  explain: Tr;
  actionId: string;
}

export interface Quiz {
  questions: QuizQuestion[];
  passMark: number;
}

export interface QuizAttempt {
  id: string;
  at: number;
  answers: number[];
  correct: boolean[];
  score: number;
  passed: boolean;
}

export interface Signature {
  dataUrl: string;
  signedAt: number;
  strokes: number;
}

export interface Approval {
  approverId: string;
  approverName: string;
  approverTitle: string;
  approvedAt: number;
  status: 'APPROVED';
}

export type SessionStatus = 'DRAFT' | 'APPROVED' | 'DISTRIBUTED';
export type WizardStep = 'capture' | 'analysis' | 'script' | 'lang' | 'video' | 'approve' | 'share';

export interface TBMSession {
  id: string; // TBM-YYMMDD-XXXX — 반장/근로자/관리자 공통 세션 ID
  siteId: string;
  foremanId: string;
  foremanName: string;
  date: string; // YYYY-MM-DD
  workType: WorkTypeId;
  workChosen?: boolean;
  floor: number | null;
  remote?: boolean; // 다른 기기에서 동기화되어 들어온 세션
  title: string;
  status: SessionStatus;
  step: WizardStep;
  photos: SitePhoto[];
  analysis: { state: 'NONE' | 'DONE'; mode: 'DEMO' | 'CLAUDE'; at?: number; note?: string };
  hazards: Hazard[];
  hazardsConfirmedAt?: number;
  script: EducationScript | null;
  languages: ForeignLang[];
  translations: Translation[];
  video: EducationVideo;
  quiz: Quiz | null;
  targets: string[]; // worker ids
  approval?: Approval;
  distributedAt?: number;
  /** 근로자 링크 유효기간 (없으면 승인일 23:59) */
  linkExpiresAt?: number;
  /** 링크 재발급 차수 — 재발급하면 이전 링크는 이 기기·동기화 서버 기준으로 무효 */
  linkVersion?: number;
  linkReissuedAt?: number;
  createdAt: number;
  updatedAt: number;
  seeded?: boolean;
}

export type RecordStatus = 'NOT_STARTED' | 'WATCHING' | 'QUIZ_PENDING' | 'SIGN_PENDING' | 'DONE' | 'RETRAIN';

export interface EducationRecord {
  id: string; // `${sessionId}~${workerId}`
  sessionId: string;
  workerId: string;
  workerName: string;
  siteId: string;
  lang: ForeignLang;
  status: RecordStatus;
  openedAt?: number;
  videoStartedAt?: number;
  watchedAt?: number;
  watched: boolean;
  attempts: QuizAttempt[];
  score?: number;
  passed?: boolean;
  signature?: Signature;
  completedAt?: number;
  retrainRequestedAt?: number;
  updatedAt: number;
  origin: 'local' | 'remote' | 'seed';
}

export interface Settings {
  passMark: number;
  tts: boolean;
  aiMode: 'DEMO' | 'CLAUDE';
}

export interface DB {
  version: number;
  users: User[];
  sites: Site[];
  workers: Worker[];
  sessions: TBMSession[];
  records: EducationRecord[];
  settings: Settings;
  draftId: string | null;
  seededAt: number;
  /** 데모 세션에 위험 조치 예시 상태를 채웠는지 (기존 저장 데이터 변환용) */
  fixSeeded?: boolean;
  /** 알림함 '모두 읽음' 시각 (역할별) */
  noticeSeen?: Partial<Record<NoticeRole, number>>;
  /** 하나씩 열어 본 알림 ID */
  noticeRead?: string[];
}
export type NoticeRole = 'foreman' | 'admin';
