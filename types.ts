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
}
