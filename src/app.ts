import {
  App,
  applyDocumentTheme,
  applyHostFonts,
} from '@modelcontextprotocol/ext-apps';

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// ---------- Linear SVG Icon System (Zero raw UI emojis) ----------
const ICONS = {
  play: `<svg class="ico ico-fill" viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  pause: `<svg class="ico ico-fill" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
  refresh: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`,
  sparkle: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.3L19 10l-5.1 1.7L12 17l-1.9-5.3L5 10l5.1-1.7L12 3z"/></svg>`,
  compare: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="8" height="16" rx="1.5"/><rect x="13" y="4" width="8" height="16" rx="1.5"/></svg>`,
  close: `<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  send: `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 2L11 13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
  box: `<svg class="ico" style="width:11px;height:11px;" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="4 2"/></svg>`,
  pin: `<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/></svg>`,
  disk: `<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><line x1="4" y1="14" x2="20" y2="14"/><circle cx="16.5" cy="17" r="0.8" fill="currentColor" stroke="none"/></svg>`,
  sync: `<svg class="ico ico-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></svg>`,
};

// ---------- Runtime Mode Detection (Antigravity MCP App vs Standalone Web Studio) ----------
const urlParams = new URLSearchParams(window.location.search);
const IS_WEB_MODE = urlParams.get('mode') === 'web' || window.parent === window;
const WEB_TOKEN = urlParams.get('token') || '';
const WEB_CLIENT = (urlParams.get('client') || 'standalone').toLowerCase();

const CLIENT_LABELS: Record<string, string> = {
  codex: 'Codex',
  workbuddy: 'WorkBuddy',
  claude_code: 'Claude Code',
  antigravity: 'Antigravity',
  standalone: 'AI 对话',
};
const WEB_CLIENT_LABEL = CLIENT_LABELS[WEB_CLIENT] || WEB_CLIENT;

const WEB_ROUTE_MAP: Record<string, string> = {
  app_load_video: '/api/load',
  app_refresh_latest: '/api/refresh',
  app_save_notes: '/api/notes',
  app_save_snapshot: '/api/snapshot',
  app_pick_local_file: '/api/pick-file',
  app_list_recent_videos: '/api/recent',
  app_archive_session: '/api/archive',
  app_submit_review: '/api/submit-review',
  app_check_update: '/api/check-update',
};

type NoteCategory = 'fix' | 'feel' | 'audio' | 'global';

interface BoxRect {
  nx: number; // 0..1 normalized within actual rendered video
  ny: number;
  nw: number;
  nh: number;
  px: number; // native video pixel coords
  py: number;
  pw: number;
  ph: number;
}

interface ReviewNote {
  id: string;
  category: NoteCategory;
  timeSec: number;
  timecode: string;
  frame: number;
  text: string;
  box?: BoxRect | null;
  snapshotPath?: string;
  snapshotUrl?: string;
  createdAt: string;
}

interface VideoInfo {
  id: string;
  path: string;
  name: string;
  title: string;
  url: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  codec?: string;
  fileSizeMB?: number;
  mtimeMs?: number;
}

interface RecentVideo {
  path: string;
  name: string;
  folder: string;
  sizeMB: number;
  mtimeMs: number;
}

interface ActiveSessionItem {
  sessionId: string;
  videoPath: string;
  title: string;
  episodeId?: string;
  notesCount: number;
  openedAt?: string;
  updatedAt?: string;
  mtimeMs?: number;
  isFreshRender?: boolean;
}

interface UpdateInfo {
  ok: boolean;
  offline: boolean;
  disabled: boolean;
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  repoUrl: string;
  installDir: string;
  updateCmd: string;
  agentPrompt: string;
  checkedAt: string;
}

interface SessionPayload {
  empty?: boolean;
  explicitOpen?: boolean;
  conversationId?: string;
  artifactsDir?: string;
  mediaOrigin?: string;
  token?: string;
  sessionId?: string;
  episodeId?: string;
  openedAt?: string;
  video?: VideoInfo | null;
  compareVideo?: VideoInfo | null;
  notes?: ReviewNote[];
  activeSessions?: ActiveSessionItem[];
  recentVideos?: RecentVideo[];
}

const CAT_META: Record<NoteCategory, { label: string; short: string; color: string; promptTag: string }> = {
  fix: { label: '精确修改', short: '修改', color: '#EF4444', promptTag: '精确修改' },
  feel: { label: '体感卡点', short: '方案', color: '#F59E0B', promptTag: '体感卡点·请先给2套方案' },
  audio: { label: '纯声音', short: '声音', color: '#A855F7', promptTag: '纯声音问题' },
  global: { label: '全局意见', short: '全局', color: '#3B82F6', promptTag: '全局意见' },
};

const SPEEDS = [0.25, 0.5, 1.0, 1.5, 2.0];

// ---------- State ----------
const state = {
  sessionId: '',
  conversationId: '',
  artifactsDir: '',
  episodeId: '',
  openedAt: '',
  mediaOrigin: '',
  token: '',
  video: null as VideoInfo | null,
  compareVideo: null as VideoInfo | null,
  notes: [] as ReviewNote[],
  activeSessions: [] as ActiveSessionItem[],
  recentVideos: [] as RecentVideo[],
  hasConnected: false,
  savedViewVideoPath: '',
  savedViewComparePath: '',
  canPersistViewState: false,
  awaitingRevision: false,
  pendingUpdateName: '',
  isPeeking: false,
  userSplitRowPct: null as number | null,
  userSplitColPct: null as number | null,
  selectedCat: 'fix' as NoteCategory,
  filterCat: 'all' as 'all' | NoteCategory,
  activeNoteId: '' as string,
  drawMode: false,
  pendingBox: null as BoxRect | null,
  isDraggingBox: false,
  dragStart: { x: 0, y: 0 },
  dragCurr: { x: 0, y: 0 },
  speedIdx: 2,
  audioCurtain: false,
  compareAudioSource: 'main' as 'main' | 'compare',
  drawerTarget: 'main' as 'main' | 'compare',
  canSendMessage: true,
  canUpdateContext: true,
};

// ---------- DOM Elements ----------
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const mainVideo = $<HTMLVideoElement>('mainVideo');
const mainPane = $<HTMLDivElement>('mainPane');
const stageWrap = $<HTMLDivElement>('stageWrap');
const compareVideo = $<HTMLVideoElement>('compareVideo');
const comparePane = $<HTMLDivElement>('comparePane');
const splitResizer = $<HTMLDivElement>('splitResizer');
const workspaceEl = document.querySelector<HTMLElement>('.workspace')!;
const leftColEl = document.querySelector<HTMLElement>('.left-col')!;
const transportEl = document.querySelector<HTMLElement>('.transport')!;
const compareLabel = $<HTMLDivElement>('compareLabel');
const mainLabel = $<HTMLDivElement>('mainLabel');
const overlayCanvas = $<HTMLCanvasElement>('overlayCanvas');
const ctx = overlayCanvas.getContext('2d')!;
const drawBanner = $<HTMLDivElement>('drawBanner');
const audioCurtain = $<HTMLDivElement>('audioCurtain');
const curtainTc = $<HTMLDivElement>('curtainTc');
const emptyStage = $<HTMLDivElement>('emptyStage');

const videoTitleEl = $<HTMLDivElement>('videoTitle');
const videoSpecsEl = $<HTMLDivElement>('videoSpecs');
const refreshPopover = $<HTMLDivElement>('refreshPopover');
const refreshPopList = $<HTMLDivElement>('refreshPopList');
const btnAskChatFromDrawer = $<HTMLButtonElement>('btnAskChatFromDrawer');
const timelineTrack = $<HTMLDivElement>('timelineTrack');
const timelineRail = $<HTMLDivElement>('timelineRail');
const timelineFill = $<HTMLDivElement>('timelineFill');
const timelineThumb = $<HTMLDivElement>('timelineThumb');
const timelineMarkers = $<HTMLDivElement>('timelineMarkers');
const tcText = $<HTMLSpanElement>('tcText');
const frameText = $<HTMLSpanElement>('frameText');
const composerMeta = $<HTMLSpanElement>('composerMeta');
const compareAudioBar = $<HTMLDivElement>('compareAudioBar');

const btnPlay = $<HTMLButtonElement>('btnPlay');
const btnSpeed = $<HTMLButtonElement>('btnSpeed');
const btnDraw = $<HTMLButtonElement>('btnDraw');
const btnRefresh = $<HTMLButtonElement>('btnRefresh');
const btnAudioPass = $<HTMLButtonElement>('btnAudioPass');
const btnCompare = $<HTMLButtonElement>('btnCompare');
const btnHearMain = $<HTMLButtonElement>('btnHearMain');
const btnHearCompare = $<HTMLButtonElement>('btnHearCompare');

const boxBadge = $<HTMLDivElement>('boxBadge');
const boxBadgeText = $<HTMLSpanElement>('boxBadgeText');
const noteInput = $<HTMLTextAreaElement>('noteInput');
const notesList = $<HTMLDivElement>('notesList');

const btnSendChat = $<HTMLButtonElement>('btnSendChat');
const btnAttachCtx = $<HTMLButtonElement>('btnAttachCtx');
const btnCopyPrompt = $<HTMLButtonElement>('btnCopyPrompt');
const btnShortcuts = $<HTMLButtonElement>('btnShortcuts');
const btnAppUpdate = $<HTMLButtonElement>('btnAppUpdate');
const appUpdateLabel = $<HTMLSpanElement>('appUpdateLabel');
const brandEmblem = $<HTMLDivElement>('brandEmblem');
const composerCard = $<HTMLDivElement>('composerCard');
const catRowEl = $<HTMLDivElement>('catRow');
const catSlider = $<HTMLDivElement>('catSlider');
const filterTabsEl = $<HTMLDivElement>('filterTabs');
const filterSlider = $<HTMLDivElement>('filterSlider');
const timelineTicks = $<HTMLDivElement>('timelineTicks');
const timelineHoverTip = $<HTMLDivElement>('timelineHoverTip');
const empty3dCanvas = $<HTMLCanvasElement>('empty3dCanvas');
const audio3dCanvas = $<HTMLCanvasElement>('audio3dCanvas');

const videoDrawer = $<HTMLDivElement>('videoDrawer');
const videoDrawerCard = $<HTMLDivElement>('videoDrawerCard');
const shortcutsModal = $<HTMLDivElement>('shortcutsModal');
const shortcutsCard = $<HTMLDivElement>('shortcutsCard');
const appVersionText = $<HTMLSpanElement>('appVersionText');
const btnManualCheckUpdate = $<HTMLButtonElement>('btnManualCheckUpdate');
const updateModal = $<HTMLDivElement>('updateModal');
const updateCard = $<HTMLDivElement>('updateCard');
const updateVersionBadge = $<HTMLSpanElement>('updateVersionBadge');
const updateRepoLink = $<HTMLAnchorElement>('updateRepoLink');
const updateCmdCode = $<HTMLElement>('updateCmdCode');
const btnCopyUpdateCmd = $<HTMLButtonElement>('btnCopyUpdateCmd');
const btnSendUpdateToAgent = $<HTMLButtonElement>('btnSendUpdateToAgent');
const btnCopyUpdatePrompt = $<HTMLButtonElement>('btnCopyUpdatePrompt');
const btnDismissUpdate = $<HTMLButtonElement>('btnDismissUpdate');
const drawerTitle = $<HTMLSpanElement>('drawerTitle');
const manualPathInput = $<HTMLInputElement>('manualPathInput');
const recentSearchInput = $<HTMLInputElement>('recentSearchInput');
const recentList = $<HTMLDivElement>('recentList');
const toastEl = $<HTMLDivElement>('toast');

// ---------- React Bits Motion Utilities (Spotlight / TiltedCard / Magnetic / Sliding Capsule) ----------

function attachSpotlight(el: HTMLElement | null) {
  if (!el || REDUCED_MOTION) return;
  el.addEventListener('pointermove', (ev) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${ev.clientX - r.left}px`);
    el.style.setProperty('--my', `${ev.clientY - r.top}px`);
  });
}

function attachTiltedCard(el: HTMLElement | null, maxDeg = 4.5, skipSelector?: string) {
  if (!el || REDUCED_MOTION) return;
  el.addEventListener('pointermove', (ev) => {
    if (skipSelector && (ev.target as HTMLElement)?.closest(skipSelector)) {
      el.style.transform = '';
      return;
    }
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = (ev.clientX - r.left) / r.width - 0.5;
    const py = (ev.clientY - r.top) / r.height - 0.5;
    const rx = (-py * maxDeg * 2).toFixed(2);
    const ry = (px * maxDeg * 2).toFixed(2);
    el.style.transform = `perspective(760px) rotateX(${rx}deg) rotateY(${ry}deg)`;
  });
  el.addEventListener('pointerleave', () => {
    el.style.transform = '';
  });
}

function attachMagnetic(el: HTMLElement | null, strength = 2.2) {
  if (!el || REDUCED_MOTION) return;
  el.addEventListener('pointermove', (ev) => {
    if ((el as HTMLButtonElement).disabled) return;
    const r = el.getBoundingClientRect();
    const dx = ((ev.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2 * strength;
    const dy = ((ev.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2 * strength;
    el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;
  });
  el.addEventListener('pointerleave', () => {
    el.style.transform = '';
  });
}

function syncPillSlider(container: HTMLElement, activeEl: HTMLElement | null, sliderEl: HTMLElement) {
  if (!activeEl || !container.offsetWidth) {
    sliderEl.style.width = '0px';
    sliderEl.style.height = '0px';
    return;
  }
  const cRect = container.getBoundingClientRect();
  const aRect = activeEl.getBoundingClientRect();
  const x = aRect.left - cRect.left + container.scrollLeft;
  const y = aRect.top - cRect.top + container.scrollTop;
  sliderEl.style.width = `${aRect.width.toFixed(1)}px`;
  sliderEl.style.height = `${aRect.height.toFixed(1)}px`;
  sliderEl.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
}

function syncAllSliders() {
  const activeCat = catRowEl.querySelector<HTMLElement>('.cat-pill.selected');
  if (activeCat) {
    catSlider.dataset.cat = activeCat.dataset.cat || 'fix';
    syncPillSlider(catRowEl, activeCat, catSlider);
  }
  const activeFilter = filterTabsEl.querySelector<HTMLElement>('.filter-tab.active');
  if (activeFilter) {
    syncPillSlider(filterTabsEl, activeFilter, filterSlider);
  }
}

// ---------- Native 3D Canvas Engines (Offline CSP-Safe, Auto-Pausing) ----------

class EmptyPrism3D {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId = 0;
  private running = false;
  private t = 0;
  private targetRx = 0;
  private targetRy = 0;
  private curRx = 0;
  private curRy = 0;
  private particles: Array<{ x: number; y: number; z: number; s: number; c: number }> = [];
  private vertices: Array<[number, number, number]> = [
    [0, -1.25, 0],
    [1.05, 0, 0],
    [0, 0, 1.05],
    [-1.05, 0, 0],
    [0, 0, -1.05],
    [0, 1.25, 0],
  ];
  private edges: Array<[number, number]> = [
    [0, 1], [0, 2], [0, 3], [0, 4],
    [5, 1], [5, 2], [5, 3], [5, 4],
    [1, 2], [2, 3], [3, 4], [4, 1],
  ];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    for (let i = 0; i < 42; i++) {
      this.particles.push({
        x: (Math.random() - 0.5) * 4.4,
        y: (Math.random() - 0.5) * 3.0,
        z: (Math.random() - 0.5) * 3.6,
        s: 0.7 + Math.random() * 1.6,
        c: Math.random() > 0.35 ? 0 : 1,
      });
    }
    window.addEventListener('pointermove', (ev) => {
      if (!this.running) return;
      this.targetRy = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 0.7;
      this.targetRx = (ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 0.45;
    });
  }

  private resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: rect.width, h: rect.height };
  }

  private project(x: number, y: number, z: number, cx: number, cy: number, scale: number, rx: number, ry: number) {
    const cosy = Math.cos(ry), siny = Math.sin(ry);
    const cosx = Math.cos(rx), sinx = Math.sin(rx);
    const x1 = x * cosy + z * siny;
    const z1 = -x * siny + z * cosy;
    const y2 = y * cosx - z1 * sinx;
    const z2 = y * sinx + z1 * cosx;
    const fov = 4.2;
    const p = fov / Math.max(1.2, fov + z2);
    return { sx: cx + x1 * scale * p, sy: cy + y2 * scale * p, p, z: z2 };
  }

  private drawFrame = () => {
    if (!this.running) return;
    if (document.hidden) {
      this.stop();
      return;
    }
    const { w, h } = this.resize();
    const c = this.ctx;
    c.clearRect(0, 0, w, h);

    this.t += REDUCED_MOTION ? 0 : 0.0085;
    this.curRx += (this.targetRx - this.curRx) * 0.05;
    this.curRy += (this.targetRy - this.curRy) * 0.05;

    const cx = w * 0.5;
    const cy = h * 0.48;
    const scale = Math.min(w, h) * 0.34;
    const ry = this.t * 0.72 + this.curRy;
    const rx = 0.28 + Math.sin(this.t * 0.55) * 0.14 + this.curRx;

    // Ambient halo behind prism
    const g = c.createRadialGradient(cx, cy, 4, cx, cy, scale * 1.45);
    g.addColorStop(0, 'rgba(227, 129, 91, 0.16)');
    g.addColorStop(0.45, 'rgba(200, 90, 50, 0.05)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);

    // Floating micro-particles
    for (const pt of this.particles) {
      const py = pt.y + Math.sin(this.t * 1.2 + pt.x * 2) * 0.08;
      const proj = this.project(pt.x, py, pt.z, cx, cy, scale * 0.86, rx * 0.5, ry * 0.45);
      const alpha = Math.max(0.08, Math.min(0.55, (proj.p - 0.55) * 0.7));
      c.fillStyle = pt.c === 0 ? `rgba(227,129,91,${alpha.toFixed(3)})` : `rgba(190,200,225,${(alpha * 0.65).toFixed(3)})`;
      c.beginPath();
      c.arc(proj.sx, proj.sy, pt.s * proj.p, 0, Math.PI * 2);
      c.fill();
    }

    // Outer viewfinder orbital ring
    c.strokeStyle = 'rgba(227, 129, 91, 0.2)';
    c.lineWidth = 1;
    c.beginPath();
    const ringSegs = 64;
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const p = this.project(Math.cos(a) * 1.55, 0, Math.sin(a) * 1.55, cx, cy, scale, rx + 0.55, ry * 0.35);
      if (i === 0) c.moveTo(p.sx, p.sy);
      else c.lineTo(p.sx, p.sy);
    }
    c.stroke();

    // Inner counter-tilted aperture ring
    c.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    c.setLineDash([4, 6]);
    c.beginPath();
    for (let i = 0; i <= ringSegs; i++) {
      const a = (i / ringSegs) * Math.PI * 2;
      const p = this.project(Math.cos(a) * 1.32, Math.sin(a) * 0.38, Math.sin(a) * 1.32, cx, cy, scale, -rx * 0.6, -ry * 0.5);
      if (i === 0) c.moveTo(p.sx, p.sy);
      else c.lineTo(p.sx, p.sy);
    }
    c.stroke();
    c.setLineDash([]);

    // Project 3D cinema prism wireframe
    const pts = this.vertices.map(([vx, vy, vz]) => this.project(vx, vy, vz, cx, cy, scale, rx, ry));
    // Translucent facets
    const faces = [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 1], [5, 2, 1], [5, 3, 2]];
    for (let i = 0; i < faces.length; i++) {
      const [a, b, d] = faces[i];
      const depth = (pts[a].z + pts[b].z + pts[d].z) / 3;
      const shade = Math.max(0.018, Math.min(0.11, 0.06 - depth * 0.035));
      c.fillStyle = i < 4 ? `rgba(227, 129, 91, ${shade.toFixed(3)})` : `rgba(255, 255, 255, ${(shade * 0.45).toFixed(3)})`;
      c.beginPath();
      c.moveTo(pts[a].sx, pts[a].sy);
      c.lineTo(pts[b].sx, pts[b].sy);
      c.lineTo(pts[d].sx, pts[d].sy);
      c.closePath();
      c.fill();
    }
    // Crisp specular edges
    for (const [a, b] of this.edges) {
      const depth = (pts[a].z + pts[b].z) * 0.5;
      const alpha = Math.max(0.14, Math.min(0.68, 0.42 - depth * 0.2));
      c.strokeStyle = `rgba(235, 160, 128, ${alpha.toFixed(3)})`;
      c.lineWidth = depth < 0 ? 1.35 : 0.9;
      c.beginPath();
      c.moveTo(pts[a].sx, pts[a].sy);
      c.lineTo(pts[b].sx, pts[b].sy);
      c.stroke();
    }
    // Luminous vertices
    for (const p of pts) {
      c.fillStyle = 'rgba(255, 224, 210, 0.85)';
      c.beginPath();
      c.arc(p.sx, p.sy, 2.2 * p.p, 0, Math.PI * 2);
      c.fill();
    }

    this.rafId = window.requestAnimationFrame(this.drawFrame);
  };

  start() {
    if (this.running || document.hidden) return;
    this.running = true;
    this.drawFrame();
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }
}

class AudioOrb3D {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private videoEl: HTMLVideoElement;
  private rafId = 0;
  private running = false;
  private t = 0;
  private spherePts: Array<{ x: number; y: number; z: number; idx: number }> = [];
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private audioInitFailed = false;

  constructor(canvas: HTMLCanvasElement, videoEl: HTMLVideoElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.videoEl = videoEl;

    // Fibonacci sphere lattice (~180 luminous dots)
    const count = 180;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radius = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      this.spherePts.push({
        x: Math.cos(theta) * radius,
        y,
        z: Math.sin(theta) * radius,
        idx: i,
      });
    }
  }

  private ensureAudioGraph() {
    if (this.audioInitFailed) return;
    if (this.audioCtx) {
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) {
        this.audioInitFailed = true;
        return;
      }
      const ctx = new AC();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.8;
      // Attach MediaElementSource at most once and ALWAYS route through destination so audio never mutes!
      const src = ctx.createMediaElementSource(this.videoEl);
      src.connect(analyser);
      analyser.connect(ctx.destination);
      this.audioCtx = ctx;
      this.analyser = analyser;
      this.sourceNode = src;
      this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    } catch {
      this.audioInitFailed = true;
    }
  }

  resumeIfNeeded() {
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
  }

  private resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: rect.width, h: rect.height };
  }

  private drawFrame = () => {
    if (!this.running) return;
    if (document.hidden) {
      this.stop();
      return;
    }
    const { w, h } = this.resize();
    const c = this.ctx;
    c.clearRect(0, 0, w, h);

    const playing = !this.videoEl.paused;
    let avgEnergy = 0;
    if (this.analyser && this.freqData && playing) {
      this.analyser.getByteFrequencyData(this.freqData);
      let sum = 0;
      for (let i = 0; i < this.freqData.length; i++) sum += this.freqData[i];
      avgEnergy = sum / (this.freqData.length * 255);
    } else if (playing) {
      avgEnergy = 0.22 + Math.abs(Math.sin(this.t * 3.1)) * 0.16;
    }

    this.t += REDUCED_MOTION ? 0 : (playing ? 0.014 : 0.006);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.36;

    // Breathing radial glow
    const glowR = baseR * (1.35 + avgEnergy * 0.65);
    const bg = c.createRadialGradient(cx, cy, 2, cx, cy, glowR);
    bg.addColorStop(0, `rgba(168, 85, 247, ${(0.22 + avgEnergy * 0.35).toFixed(3)})`);
    bg.addColorStop(0.55, `rgba(200, 90, 50, ${(0.08 + avgEnergy * 0.14).toFixed(3)})`);
    bg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    const ry = this.t * 0.9;
    const rx = 0.35 + Math.sin(this.t * 0.45) * 0.18;
    const cosy = Math.cos(ry), siny = Math.sin(ry);
    const cosx = Math.cos(rx), sinx = Math.sin(rx);

    // Dual inclined harmonic orbital rings
    for (let ring = 0; ring < 2; ring++) {
      const tilt = ring === 0 ? 0.42 : -0.58;
      const rad = baseR * (ring === 0 ? 1.24 + avgEnergy * 0.28 : 1.42 + avgEnergy * 0.22);
      c.strokeStyle = ring === 0
        ? `rgba(196, 181, 253, ${(0.22 + avgEnergy * 0.35).toFixed(3)})`
        : `rgba(227, 129, 91, ${(0.16 + avgEnergy * 0.25).toFixed(3)})`;
      c.lineWidth = ring === 0 ? 1.3 : 1;
      c.beginPath();
      const segs = 72;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const bin = this.freqData ? this.freqData[i % this.freqData.length] / 255 : 0;
        const wobble = playing ? (bin * 0.24 + Math.sin(a * 6 + this.t * 4) * 0.03) : Math.sin(a * 4 + this.t * 2) * 0.025;
        const r = rad * (1 + wobble);
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * Math.sin(tilt);
        const z = Math.sin(a) * r * Math.cos(tilt);
        const px = cx + (x * cosy + z * siny);
        const py = cy + (y * cosx - (-x * siny + z * cosy) * sinx) * 0.86;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.stroke();
    }

    // 3D Sound-Orb fibonacci particles
    for (const p of this.spherePts) {
      const binIdx = p.idx % (this.freqData?.length || 32);
      const bin = this.freqData && playing ? this.freqData[binIdx] / 255 : 0;
      const breath = Math.sin(this.t * 2.2 + p.y * 4 + p.x * 3) * (playing ? 0.08 : 0.045);
      const amp = 1 + breath + bin * 0.42;

      const x0 = p.x * baseR * amp;
      const y0 = p.y * baseR * amp;
      const z0 = p.z * baseR * amp;
      const x1 = x0 * cosy + z0 * siny;
      const z1 = -x0 * siny + z0 * cosy;
      const y2 = y0 * cosx - z1 * sinx;
      const z2 = y0 * sinx + z1 * cosx;

      const depth = (z2 / Math.max(1, baseR * 1.4) + 1) * 0.5;
      const scale = 0.65 + depth * 0.72;
      const alpha = Math.max(0.12, Math.min(0.92, 0.22 + depth * 0.65 + bin * 0.25));
      const mixWarm = bin > 0.45 || p.idx % 7 === 0;
      c.fillStyle = mixWarm
        ? `rgba(227, 129, 91, ${alpha.toFixed(3)})`
        : `rgba(192, 132, 252, ${alpha.toFixed(3)})`;
      c.beginPath();
      c.arc(cx + x1 * scale, cy + y2 * scale, (1.2 + bin * 2.1) * scale, 0, Math.PI * 2);
      c.fill();
    }

    this.rafId = window.requestAnimationFrame(this.drawFrame);
  };

  start() {
    this.ensureAudioGraph();
    if (this.running || document.hidden) return;
    this.running = true;
    this.drawFrame();
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }
}

const emptyPrism3d = new EmptyPrism3D(empty3dCanvas);
const audioOrb3d = new AudioOrb3D(audio3dCanvas, mainVideo);

// ---------- Helpers ----------

let toastTimer: number | undefined;
function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2200);
}

function getFps(): number {
  return state.video?.fps && state.video.fps > 0 ? state.video.fps : 60;
}

function getDuration(): number {
  const d = mainVideo.duration;
  if (Number.isFinite(d) && d > 0) return d;
  return state.video?.durationSec || 0;
}

function formatTimecode(sec: number): string {
  const s = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(s / 60);
  const rem = s - mins * 60;
  const whole = Math.floor(rem);
  const ms = Math.round((rem - whole) * 1000);
  if (ms === 1000) {
    return `${String(mins).padStart(2, '0')}:${String(whole + 1).padStart(2, '0')}.000`;
  }
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

function getOrientationTag(w: number, h: number): { mode: 'portrait' | 'landscape' | 'square'; label: string } {
  if (!w || !h) return { mode: 'landscape', label: '横屏' };
  const ratio = w / h;
  if (ratio < 0.92) return { mode: 'portrait', label: '竖屏' };
  if (ratio > 1.08) return { mode: 'landscape', label: '横屏' };
  return { mode: 'square', label: '方屏' };
}

function getCompareLayout(
  mainW?: number,
  mainH?: number,
  cmpW?: number,
  cmpH?: number
): 'stack' | 'side' {
  const mw = mainW || mainVideo.videoWidth || state.video?.width || 1920;
  const mh = mainH || mainVideo.videoHeight || state.video?.height || 1080;
  const mainOrient = getOrientationTag(mw, mh).mode;
  if (mainOrient === 'landscape') return 'stack';
  if (mainOrient === 'portrait') return 'side';

  const cw = cmpW || compareVideo.videoWidth || state.compareVideo?.width || 0;
  const ch = cmpH || compareVideo.videoHeight || state.compareVideo?.height || 0;
  if (cw && ch) {
    const cmpOrient = getOrientationTag(cw, ch).mode;
    if (cmpOrient === 'landscape') return 'stack';
    if (cmpOrient === 'portrait') return 'side';
  }
  return stageWrap.clientWidth >= stageWrap.clientHeight ? 'side' : 'stack';
}

function applyVideoOrientationLayout(w?: number, h?: number) {
  const vw = w || mainVideo.videoWidth || state.video?.width || 1920;
  const vh = h || mainVideo.videoHeight || state.video?.height || 1080;
  const { mode, label } = getOrientationTag(vw, vh);
  const prevOrient = document.body.dataset.orientation;
  const prevCompare = document.body.dataset.compare;
  const nextCompare = state.compareVideo ? 'true' : 'false';
  if ((prevOrient && prevOrient !== mode) || (prevCompare && prevCompare !== nextCompare)) {
    state.userSplitRowPct = null;
    state.userSplitColPct = null;
  }
  const ratioNum = Math.max(0.25, Math.min(4, vw / Math.max(1, vh)));
  document.body.dataset.orientation = mode;
  document.body.dataset.compare = nextCompare;
  if (state.compareVideo) {
    document.body.dataset.compareLayout = getCompareLayout(vw, vh);
  } else {
    delete document.body.dataset.compareLayout;
  }
  stageWrap.style.setProperty('--video-aspect', `${vw} / ${vh}`);
  stageWrap.style.setProperty('--video-ratio-num', ratioNum.toFixed(4));
  if (state.video) {
    videoSpecsEl.textContent = `${label} ${vw}×${vh} · ${state.video.fps}fps · ${formatTimecode(state.video.durationSec)}${state.video.fileSizeMB ? ` · ${state.video.fileSizeMB}MB` : ''}`;
  }
  updateAdaptiveLayout();
}

function fitVideoStage() {
  const vw = mainVideo.videoWidth || state.video?.width || 1920;
  const vh = mainVideo.videoHeight || state.video?.height || 1080;
  const mainRatio = Math.max(0.2, Math.min(5, vw / Math.max(1, vh)));

  const cs = window.getComputedStyle(stageWrap);
  const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
  const availW = Math.max(80, stageWrap.clientWidth - padX);
  const availH = Math.max(80, stageWrap.clientHeight - padY);

  if (state.compareVideo && !comparePane.classList.contains('hidden')) {
    const gap = 8;
    const cw = compareVideo.videoWidth || state.compareVideo.width || vw;
    const ch = compareVideo.videoHeight || state.compareVideo.height || vh;
    const cmpRatio = Math.max(0.2, Math.min(5, cw / Math.max(1, ch)));
    const compareLayout = getCompareLayout(vw, vh, cw, ch);
    document.body.dataset.compareLayout = compareLayout;

    const fitBox = (ratio: number, maxW: number, maxH: number) => {
      let w = maxW;
      let h = w / ratio;
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
      return { w: Math.max(40, Math.floor(w)), h: Math.max(40, Math.floor(h)) };
    };

    const ratioSpread = Math.max(mainRatio, cmpRatio) / Math.min(mainRatio, cmpRatio);
    let mBox: { w: number; h: number };
    let cBox: { w: number; h: number };

    if (compareLayout === 'stack') {
      // Landscape compare: stack top & bottom so each frame uses full horizontal width
      const usableH = Math.max(80, availH - gap);
      if (ratioSpread <= 1.6) {
        const hMainFull = availW / mainRatio;
        const hCmpFull = availW / cmpRatio;
        const totalH = hMainFull + hCmpFull;
        const scale = totalH > usableH ? usableH / totalH : 1;
        const sharedW = Math.max(40, Math.floor(availW * scale));
        mBox = { w: sharedW, h: Math.max(40, Math.floor(hMainFull * scale)) };
        cBox = { w: sharedW, h: Math.max(40, Math.floor(hCmpFull * scale)) };
      } else {
        const eachMaxH = Math.max(50, usableH / 2);
        mBox = fitBox(mainRatio, availW, eachMaxH);
        cBox = fitBox(cmpRatio, availW, eachMaxH);
      }
    } else {
      // Portrait compare: place left & right so each frame uses full vertical height
      const usableW = Math.max(80, availW - gap);
      if (ratioSpread <= 1.6) {
        const wMainFull = availH * mainRatio;
        const wCmpFull = availH * cmpRatio;
        const totalW = wMainFull + wCmpFull;
        const scale = totalW > usableW ? usableW / totalW : 1;
        const sharedH = Math.max(40, Math.floor(availH * scale));
        mBox = { w: Math.max(40, Math.floor(wMainFull * scale)), h: sharedH };
        cBox = { w: Math.max(40, Math.floor(wCmpFull * scale)), h: sharedH };
      } else {
        const eachMaxW = Math.max(60, usableW / 2);
        mBox = fitBox(mainRatio, eachMaxW, availH);
        cBox = fitBox(cmpRatio, eachMaxW, availH);
      }
    }

    mainPane.style.width = `${mBox.w}px`;
    mainPane.style.height = `${mBox.h}px`;
    comparePane.style.width = `${cBox.w}px`;
    comparePane.style.height = `${cBox.h}px`;
  } else {
    let boxW = availW;
    let boxH = boxW / mainRatio;
    if (boxH > availH) {
      boxH = availH;
      boxW = boxH * mainRatio;
    }
    mainPane.style.width = `${Math.max(40, Math.floor(boxW))}px`;
    mainPane.style.height = `${Math.max(40, Math.floor(boxH))}px`;
  }

  drawOverlay();
}

function updateAdaptiveLayout() {
  const W = document.documentElement.clientWidth || window.innerWidth || 540;
  const H = document.documentElement.clientHeight || window.innerHeight || 800;
  document.body.classList.toggle('is-narrow', W < 520);
  document.body.classList.toggle('is-ultra-narrow', W < 380);
  document.body.classList.toggle('is-wide', W >= 880);
  document.body.classList.toggle('is-compact-h', H < 620);

  const orient = document.body.dataset.orientation || 'landscape';
  const isCompare = document.body.dataset.compare === 'true';
  const compareLayout = isCompare ? getCompareLayout() : 'side';
  if (isCompare) {
    document.body.dataset.compareLayout = compareLayout;
  } else {
    delete document.body.dataset.compareLayout;
  }

  // Switch seamlessly between side-by-side (row) and stacked (column) based on live pane size & video orientation
  const useRow =
    orient === 'portrait' && !isCompare
      ? W >= 620 && H >= 360
      : isCompare && compareLayout === 'stack'
        ? (W >= 720 && H >= 400) || (W >= 660 && W / Math.max(1, H) >= 1.25)
        : (W >= 800 && H >= 380) || (W >= 680 && W / Math.max(1, H) >= 1.35);

  document.body.dataset.layout = useRow ? 'row' : 'column';

  const workW = workspaceEl.clientWidth || W;
  const workH = workspaceEl.clientHeight || Math.max(300, H - 46);

  if (useRow) {
    const defaultColPct = orient === 'portrait' && !isCompare ? 47 : 57;
    const pct = state.userSplitColPct !== null ? state.userSplitColPct : defaultColPct;
    leftColEl.style.setProperty('--split-col-w', `${pct.toFixed(1)}%`);
    leftColEl.style.removeProperty('--split-row-h');
  } else {
    leftColEl.style.removeProperty('--split-col-w');
    if (state.userSplitRowPct !== null) {
      leftColEl.style.setProperty('--split-row-h', `${state.userSplitRowPct.toFixed(1)}%`);
    } else {
      // Auto-fit left-col tightly to the video's true aspect ratio so ZERO vertical space is wasted!
      const vw = mainVideo.videoWidth || state.video?.width || 1920;
      const vh = mainVideo.videoHeight || state.video?.height || 1080;
      const ratio = Math.max(0.25, Math.min(4, vw / Math.max(1, vh)));
      const transportH = transportEl.offsetHeight || (isCompare ? 114 : 78);
      const minRightH =
        isCompare && compareLayout === 'stack'
          ? H < 640 ? 220 : 242
          : H < 620 ? 225 : 250;
      const maxLeftH = Math.max(180, workH - minRightH);
      let idealStageH: number;
      if (isCompare) {
        if (compareLayout === 'stack') {
          const cw = compareVideo.videoWidth || state.compareVideo?.width || vw;
          const ch = compareVideo.videoHeight || state.compareVideo?.height || vh;
          const cmpRatio = Math.max(0.25, Math.min(4, cw / Math.max(1, ch)));
          const fullW = Math.max(120, workW - 12);
          const stackedNeedH = fullW / ratio + fullW / cmpRatio + 8 + 12;
          idealStageH = Math.min(stackedNeedH, Math.max(workH * 0.62, maxLeftH - transportH));
        } else {
          const eachW = Math.max(80, (workW - 20) / 2);
          idealStageH = Math.min(eachW / ratio + 14, workH * 0.54);
        }
      } else if (orient === 'portrait') {
        idealStageH = Math.min(workH * 0.52, (workW - 24) / ratio + 14);
      } else {
        idealStageH = Math.min(workH * 0.52, (workW - 12) / ratio + 10);
      }
      const targetLeftH = Math.min(maxLeftH, Math.max(170, Math.round(idealStageH + transportH)));
      leftColEl.style.setProperty('--split-row-h', `${targetLeftH}px`);
    }
  }

  window.requestAnimationFrame(() => {
    fitVideoStage();
    syncAllSliders();
  });
}

function getRenderedVideoRect() {
  const vw = mainVideo.videoWidth || state.video?.width || 1920;
  const vh = mainVideo.videoHeight || state.video?.height || 1080;
  const cw = mainVideo.clientWidth || overlayCanvas.clientWidth || 1;
  const ch = mainVideo.clientHeight || overlayCanvas.clientHeight || 1;
  const scale = Math.min(cw / vw, ch / vh);
  const rw = vw * scale;
  const rh = vh * scale;
  const ox = (cw - rw) / 2;
  const oy = (ch - rh) / 2;
  return { vw, vh, cw, ch, rw, rh, ox, oy };
}

function syncCanvasSize() {
  const rect = overlayCanvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (overlayCanvas.width !== w || overlayCanvas.height !== h) {
    overlayCanvas.width = w;
    overlayCanvas.height = h;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function drawOverlay() {
  syncCanvasSize();
  const { cw, ch, rw, rh, ox, oy } = getRenderedVideoRect();
  ctx.clearRect(0, 0, cw, ch);

  // 1. Draw existing boxed note ONLY when explicitly selected (paused for inspection)
  if (state.activeNoteId && mainVideo.paused) {
    const idx = state.notes.findIndex((n) => n.id === state.activeNoteId);
    const n = idx >= 0 ? state.notes[idx] : null;
    if (n && n.box && n.category !== 'global') {
      const color = CAT_META[n.category]?.color || '#EF4444';
      const x = ox + n.box.nx * rw;
      const y = oy + n.box.ny * rh;
      const w = n.box.nw * rw;
      const h = n.box.nh * rh;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      ctx.fillStyle = `${color}22`;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);

      // Number badge
      const badge = `#${idx + 1}`;
      ctx.font = 'bold 11px ui-monospace, monospace';
      const tw = ctx.measureText(badge).width + 10;
      const by = Math.max(2, y - 20);
      ctx.fillStyle = color;
      ctx.fillRect(x, by, tw, 18);
      ctx.fillStyle = '#fff';
      ctx.fillText(badge, x + 5, by + 13);
      ctx.restore();
    }
  }

  // 2. Draw pending (confirmed but not yet submitted) box
  if (state.pendingBox) {
    const color = CAT_META[state.selectedCat].color;
    const b = state.pendingBox;
    const x = ox + b.nx * rw;
    const y = oy + b.ny * rh;
    const w = b.nw * rw;
    const h = b.nh * rh;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.fillStyle = `${color}26`;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    // Corner dots
    ctx.fillStyle = '#fff';
    for (const [cx, cy] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Draw active drag marquee
  if (state.isDraggingBox) {
    const color = CAT_META[state.selectedCat].color;
    const x1 = Math.min(state.dragStart.x, state.dragCurr.x);
    const y1 = Math.min(state.dragStart.y, state.dragCurr.y);
    const w = Math.abs(state.dragCurr.x - state.dragStart.x);
    const h = Math.abs(state.dragCurr.y - state.dragStart.y);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.fillStyle = `${color}20`;
    ctx.fillRect(x1, y1, w, h);
    ctx.strokeRect(x1, y1, w, h);
    ctx.restore();
  }
}

function captureAnnotatedFramePng(box: BoxRect | null | undefined, noteIndex: number, cat: NoteCategory, tc: string): string | null {
  try {
    const vw = mainVideo.videoWidth;
    const vh = mainVideo.videoHeight;
    if (!vw || !vh || mainVideo.readyState < 2) return null;
    const maxW = 1280;
    const scale = vw > maxW ? maxW / vw : 1;
    const outW = Math.round(vw * scale);
    const outH = Math.round(vh * scale);

    const off = document.createElement('canvas');
    off.width = outW;
    off.height = outH;
    const octx = off.getContext('2d');
    if (!octx) return null;

    octx.drawImage(mainVideo, 0, 0, outW, outH);

    // Draw bounding box if present
    const color = CAT_META[cat]?.color || '#EF4444';
    if (box) {
      const bx = box.nx * outW;
      const by = box.ny * outH;
      const bw = box.nw * outW;
      const bh = box.nh * outH;
      octx.strokeStyle = color;
      octx.lineWidth = Math.max(3, Math.round(outW / 320));
      octx.fillStyle = `${color}22`;
      octx.fillRect(bx, by, bw, bh);
      octx.strokeRect(bx, by, bw, bh);

      const label = `#${noteIndex} ${CAT_META[cat].short}`;
      octx.font = `bold ${Math.max(14, Math.round(outW / 64))}px sans-serif`;
      const tw = octx.measureText(label).width + 14;
      const lh = Math.max(22, Math.round(outW / 44));
      const ly = Math.max(4, by - lh - 4);
      octx.fillStyle = color;
      octx.fillRect(bx, ly, tw, lh);
      octx.fillStyle = '#ffffff';
      octx.fillText(label, bx + 7, ly + lh - 6);
    }

    // Top-right timecode watermark
    const stamp = `${tc} · #${noteIndex}`;
    octx.font = `bold ${Math.max(13, Math.round(outW / 72))}px monospace`;
    const sw = octx.measureText(stamp).width + 16;
    octx.fillStyle = 'rgba(0,0,0,0.72)';
    octx.fillRect(outW - sw - 10, 10, sw, 26);
    octx.fillStyle = '#ffffff';
    octx.fillText(stamp, outW - sw - 2, 28);

    return off.toDataURL('image/png');
  } catch {
    return null;
  }
}

// ---------- Playback & Sync ----------

function updateTimeUI() {
  const cur = mainVideo.currentTime || 0;
  const dur = getDuration();
  const fps = getFps();
  const frame = Math.round(cur * fps);
  const tc = formatTimecode(cur);

  tcText.textContent = tc;
  frameText.textContent = `F#${frame}`;
  curtainTc.textContent = tc;

  if (state.selectedCat === 'global') {
    composerMeta.textContent = '全局意见 · 整条视频';
  } else {
    composerMeta.textContent = `当前时间点：${tc} (F#${frame})`;
  }

  const pct = dur > 0 ? Math.min(100, Math.max(0, (cur / dur) * 100)) : 0;
  timelineFill.style.width = `${pct}%`;
  timelineThumb.style.left = `${pct}%`;

  drawOverlay();
}

function seekBoth(sec: number) {
  const dur = getDuration();
  const clamped = Math.max(0, dur > 0 ? Math.min(dur, sec) : sec);
  mainVideo.currentTime = clamped;
  if (state.compareVideo && compareVideo.src) {
    const cmpDur = Number.isFinite(compareVideo.duration) && compareVideo.duration > 0 ? compareVideo.duration : clamped;
    compareVideo.currentTime = Math.min(clamped, cmpDur);
  }
  updateTimeUI();
}

function togglePlay() {
  if (!state.video) return;
  if (mainVideo.paused) {
    setDrawMode(false);
    if (state.activeNoteId) {
      state.activeNoteId = '';
      renderNotes();
      drawOverlay();
    }
    mainVideo.play().catch(() => {});
    if (state.compareVideo && compareVideo.src) {
      compareVideo.currentTime = Math.min(mainVideo.currentTime, compareVideo.duration || mainVideo.currentTime);
      compareVideo.play().catch(() => {});
    }
  } else {
    mainVideo.pause();
    if (state.compareVideo && compareVideo.src) compareVideo.pause();
  }
}

function stepFrames(deltaFrames: number) {
  if (!state.video) return;
  mainVideo.pause();
  if (state.compareVideo) compareVideo.pause();
  if (state.activeNoteId) {
    state.activeNoteId = '';
    renderNotes();
  }
  const dt = deltaFrames / getFps();
  seekBoth((mainVideo.currentTime || 0) + dt);
}

function applyPlaybackRate() {
  const rate = SPEEDS[state.speedIdx];
  mainVideo.playbackRate = rate;
  compareVideo.playbackRate = rate;
  btnSpeed.textContent = `${rate.toFixed(rate < 1 ? 2 : 1)}x`;
}

function applyCompareAudio() {
  if (!state.compareVideo) {
    mainVideo.muted = false;
    compareVideo.muted = true;
    return;
  }
  const hearMain = state.compareAudioSource === 'main';
  mainVideo.muted = !hearMain;
  compareVideo.muted = hearMain;
  btnHearMain.classList.toggle('active', hearMain);
  btnHearCompare.classList.toggle('active', !hearMain);
}

function setDrawMode(enabled: boolean) {
  state.drawMode = enabled;
  if (enabled) {
    mainVideo.pause();
    if (state.compareVideo) compareVideo.pause();
    if (state.activeNoteId) {
      state.activeNoteId = '';
      renderNotes();
    }
    if (state.selectedCat === 'global') selectCategory('fix');
    if (state.audioCurtain) toggleAudioCurtain(false);
  }
  overlayCanvas.classList.toggle('drawing', enabled);
  btnDraw.classList.toggle('active', enabled);
  drawBanner.classList.toggle('show', enabled);
  drawOverlay();
}

function setPendingBox(box: BoxRect | null) {
  state.pendingBox = box;
  if (box) {
    boxBadge.classList.add('show');
    boxBadgeText.textContent = `框选坐标: X:${box.px} Y:${box.py} · ${box.pw}×${box.ph}px`;
  } else {
    boxBadge.classList.remove('show');
  }
  drawOverlay();
}

function toggleAudioCurtain(force?: boolean) {
  state.audioCurtain = typeof force === 'boolean' ? force : !state.audioCurtain;
  audioCurtain.classList.toggle('show', state.audioCurtain);
  btnAudioPass.classList.toggle('active', state.audioCurtain);
  if (state.audioCurtain) {
    setDrawMode(false);
    selectCategory('audio');
    audioOrb3d.start();
  } else {
    audioOrb3d.stop();
  }
}

function selectCategory(cat: NoteCategory) {
  state.selectedCat = cat;
  let activeBtn: HTMLButtonElement | null = null;
  document.querySelectorAll<HTMLButtonElement>('#catRow .cat-pill').forEach((b) => {
    const isSel = b.dataset.cat === cat;
    b.classList.toggle('selected', isSel);
    if (isSel) activeBtn = b;
  });
  catSlider.dataset.cat = cat;
  if (activeBtn) syncPillSlider(catRowEl, activeBtn, catSlider);
  if (cat === 'global') {
    setPendingBox(null);
    setDrawMode(false);
    noteInput.placeholder = '输入全局意见（例：背景音乐整体降 3 dB，人声保持不变）…';
  } else if (cat === 'feel') {
    noteInput.placeholder = '描述观看卡点/别扭感受（例：还没看清上个网站名就切走了）→ AI 会先给 2 套改法…';
  } else if (cat === 'audio') {
    noteInput.placeholder = '输入声音问题（例：底噪突然断掉 / 点击与拉框音效没区分 / BGM 压词）…';
  } else {
    noteInput.placeholder = '输入精确修改意见（例：把左边框里的 09 改成 10，字号不变）…';
  }
  updateTimeUI();
}

// ---------- Render Notes, Ruler Ticks & Markers ----------

function renderTimelineTicks() {
  if (!timelineTicks) return;
  const dur = getDuration();
  const count = dur > 0 ? Math.min(40, Math.max(12, Math.round(dur / 2))) : 20;
  const frag = document.createDocumentFragment();
  for (let i = 1; i < count; i++) {
    const tick = document.createElement('div');
    const isMajor = i % 5 === 0;
    tick.className = `t-tick${isMajor ? ' major' : ''}`;
    tick.style.left = `${(i / count) * 100}%`;
    frag.appendChild(tick);
  }
  timelineTicks.innerHTML = '';
  timelineTicks.appendChild(frag);
}

let lastRenderedListKey = '';

function renderTimelineMarkers() {
  renderTimelineTicks();
  timelineMarkers.innerHTML = '';
  const dur = getDuration();
  if (dur <= 0) return;
  state.notes.forEach((n, idx) => {
    if (n.category === 'global') return;
    const pct = Math.min(100, Math.max(0, (n.timeSec / dur) * 100));
    const color = CAT_META[n.category]?.color || '#EF4444';
    const el = document.createElement('div');
    el.className = 't-marker';
    el.style.left = `${pct}%`;
    el.style.background = color;
    el.style.setProperty('--marker-color', `${color}99`);
    el.dataset.noteIdx = String(idx + 1);
    el.dataset.noteTc = n.timecode;
    el.dataset.noteText = n.text.slice(0, 28);
    el.title = `#${idx + 1} [${n.timecode}] ${n.text}`;
    el.addEventListener('click', (ev) => {
      ev.stopPropagation();
      state.activeNoteId = n.id;
      seekBoth(n.timeSec);
      renderNotes();
    });
    timelineMarkers.appendChild(el);
  });
}

function renderNotes() {
  const counts = { all: state.notes.length, fix: 0, feel: 0, audio: 0, global: 0 };
  for (const n of state.notes) counts[n.category]++;
  $('cntAll').textContent = String(counts.all);
  $('cntFix').textContent = String(counts.fix);
  $('cntFeel').textContent = String(counts.feel);
  $('cntAudio').textContent = String(counts.audio);
  $('cntGlobal').textContent = String(counts.global);

  const visible = state.notes
    .map((note, idx) => ({ note, idx }))
    .filter(({ note }) => state.filterCat === 'all' || note.category === state.filterCat);

  const nextKey = `${state.filterCat}|${visible.map(({ note }) => `${note.id}:${note.snapshotUrl ? 1 : 0}`).join(',')}`;
  const isOnlySelectionChange = nextKey === lastRenderedListKey && notesList.querySelectorAll('.note-card').length === visible.length;

  if (isOnlySelectionChange) {
    notesList.querySelectorAll<HTMLDivElement>('.note-card').forEach((card) => {
      card.classList.toggle('active-note', card.dataset.noteId === state.activeNoteId);
    });
  } else if (visible.length === 0) {
    lastRenderedListKey = nextKey;
    notesList.innerHTML = `<div class="notes-empty">暂无${state.filterCat === 'all' ? '' : CAT_META[state.filterCat].label}意见。<br/>播到问题画面按 <kbd>D</kbd> 画框，或直接输入修改意见。</div>`;
  } else {
    lastRenderedListKey = nextKey;
    notesList.innerHTML = '';
    visible.forEach(({ note, idx }, visIdx) => {
      const card = document.createElement('div');
      card.className = `note-card spotlight cat-${note.category}${note.id === state.activeNoteId ? ' active-note' : ''}${REDUCED_MOTION ? '' : ' animate-in'}`;
      card.dataset.noteId = note.id;
      card.style.setProperty('--stagger', `${Math.min(visIdx, 8) * 32}ms`);
      const tcChip = note.category === 'global' ? 'GLOBAL' : note.timecode;
      const subMeta = note.category === 'global' ? `#${idx + 1}` : `#${idx + 1} · F#${note.frame}`;
      const coordsHtml = note.box
        ? `<div class="note-box-coords">${ICONS.box}<span>${note.box.px}, ${note.box.py} · ${note.box.pw}×${note.box.ph}</span></div>`
        : '';
      const thumbHtml = note.snapshotUrl
        ? `<img class="note-thumb" src="${note.snapshotUrl}" alt="frame" />`
        : '';

      card.innerHTML = `
        <div class="note-top">
          <div class="note-meta">
            <span class="note-tc">${tcChip}</span>
            <span class="note-cat-inline ${note.category}"><span class="cat-dot ${note.category}"></span>${CAT_META[note.category].label}</span>
            <span class="note-sub-meta">${subMeta}</span>
          </div>
          <button class="ghost btn-del" data-id="${note.id}" title="删除意见" style="padding:2px 4px;color:var(--text-dim);">${ICONS.close}</button>
        </div>
        <div class="note-body">
          <div class="note-text"></div>
          ${thumbHtml}
        </div>
        ${coordsHtml}
      `;
      (card.querySelector('.note-text') as HTMLDivElement).textContent = note.text;

      attachSpotlight(card);
      attachTiltedCard(card, 2.8, '.btn-del');

      card.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).closest('.btn-del')) return;
        state.activeNoteId = note.id;
        if (note.category !== 'global') {
          mainVideo.pause();
          if (state.compareVideo) compareVideo.pause();
          seekBoth(note.timeSec);
        }
        renderNotes();
      });

      card.querySelector('.btn-del')?.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        state.notes = state.notes.filter((x) => x.id !== note.id);
        if (state.activeNoteId === note.id) state.activeNoteId = '';
        renderNotes();
        renderTimelineMarkers();
        drawOverlay();
        await persistNotes();
        const curChip = state.activeSessions.find((s) => s.sessionId === state.sessionId);
        if (curChip) {
          curChip.notesCount = state.notes.length;
          renderSessionStrip();
        }
      });

      notesList.appendChild(card);
    });
  }

  const hasNotes = state.notes.length > 0;
  btnSendChat.disabled = !hasNotes || !state.canSendMessage;
  btnAttachCtx.disabled = !hasNotes || !state.canUpdateContext;
  btnCopyPrompt.disabled = !hasNotes;
  renderTimelineMarkers();
}

// ---------- Smart Revision Prompt Builder ----------

function buildSmartRevisionPrompt(): string {
  const v = state.video;
  const globalNotes = state.notes.filter((n) => n.category === 'global');
  const timedNotes = state.notes
    .filter((n) => n.category !== 'global')
    .sort((a, b) => a.timeSec - b.timeSec);

  const lines: string[] = [];
  lines.push(`【视频审片修改单 · DADA Video Review】`);
  if (v) {
    lines.push(`- 审片视频：${v.title} (\`${v.path}\`)`);
    lines.push(`- 规格参数：${v.width}×${v.height} · ${v.fps}fps · ${formatTimecode(getDuration())}`);
  }
  if (state.compareVideo) {
    lines.push(`- 并排参考视频：${state.compareVideo.title} (\`${state.compareVideo.path}\`)`);
  }
  lines.push('');

  if (globalNotes.length > 0) {
    lines.push(`### 全局意见（${globalNotes.length} 条，适用于整条视频）`);
    globalNotes.forEach((n, i) => {
      lines.push(`${i + 1}. [全局意见] ${n.text}`);
    });
    lines.push('');
  }

  if (timedNotes.length > 0) {
    lines.push(`### 时间点与画面框选意见（${timedNotes.length} 条）`);
    timedNotes.forEach((n, i) => {
      const tag = CAT_META[n.category].promptTag;
      lines.push(`${i + 1}. \`[${n.timecode} | F#${n.frame}]\` **[${tag}]** ${n.text}`);
      if (n.box) {
        const pctX = (n.box.nx * 100).toFixed(1);
        const pctY = (n.box.ny * 100).toFixed(1);
        const pctW = (n.box.nw * 100).toFixed(1);
        const pctH = (n.box.nh * 100).toFixed(1);
        lines.push(`   - 框选区域：像素 \`x=${n.box.px}, y=${n.box.py}, w=${n.box.pw}, h=${n.box.ph}\`（归一化 \`${pctX}%, ${pctY}%, ${pctW}%×${pctH}%\`）`);
      }
      if (n.snapshotPath) {
        lines.push(`   - 标注截帧图（请用 read_file 核看红框位置）：\`${n.snapshotPath}\``);
      }
    });
    lines.push('');
  }

  return lines.join('\n').trim();
}

// ---------- Server Sync ----------

const app = new App({ name: 'DADA Video Review', version: '1.2.0' }, {});

async function callBackend(
  name: string,
  args: Record<string, unknown> = {}
): Promise<{ isError?: boolean; content?: Array<{ type?: string; text?: string }>; structuredContent?: unknown }> {
  if (!IS_WEB_MODE) {
    return (await app.callServerTool({ name, arguments: args })) as {
      isError?: boolean;
      content?: Array<{ type?: string; text?: string }>;
      structuredContent?: unknown;
    };
  }
  const route = WEB_ROUTE_MAP[name];
  if (!route) {
    return { isError: true, content: [{ type: 'text', text: `Unknown backend action: ${name}` }] };
  }
  const resp = await fetch(`${route}?token=${encodeURIComponent(WEB_TOKEN)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      isError: true,
      content: [{ type: 'text', text: data?.message || data?.content?.[0]?.text || `HTTP ${resp.status}` }],
      structuredContent: data?.structuredContent,
    };
  }
  return data;
}

async function persistNotes() {
  if (!state.sessionId || !state.video) return;
  try {
    await callBackend('app_save_notes', {
      sessionId: state.sessionId,
      videoPath: state.video.path,
      title: state.video.title,
      episodeId: state.episodeId,
      compareVideoPath: state.compareVideo?.path || '',
      compareTitle: state.compareVideo?.title || '',
      fps: getFps(),
      width: mainVideo.videoWidth || state.video.width,
      height: mainVideo.videoHeight || state.video.height,
      durationSec: getDuration(),
      notes: state.notes,
    });
  } catch (err) {
    console.warn('persistNotes failed', err);
  }
}

async function saveConversationViewState() {
  if (!state.video) return;
  state.savedViewVideoPath = state.video.path;
  state.savedViewComparePath = state.compareVideo?.path || '';
  if (!state.canPersistViewState) return;
  try {
    await app.setViewState({
      version: 1,
      videoPath: state.video.path,
      title: state.video.title,
      compareVideoPath: state.compareVideo?.path || '',
    });
  } catch {
    // non-fatal if host rejects viewState
  }
}

function renderSessionStrip() {
  // Removed per user preference to keep the stage clean and maximize video viewing area.
}

function exitCompareMode(notifyToast = true) {
  state.compareVideo = null;
  state.savedViewComparePath = '';
  comparePane.classList.add('hidden');
  mainLabel.classList.add('hidden');
  compareAudioBar.classList.remove('show');
  btnCompare.classList.remove('active');
  btnCompare.innerHTML = `${ICONS.compare}<span class="btn-label">对比</span>`;
  btnCompare.title = '加载参考视频做对比（横版上下 / 竖版左右）';
  compareVideo.pause();
  compareVideo.removeAttribute('src');
  compareVideo.load();
  applyCompareAudio();
  applyVideoOrientationLayout();
  void saveConversationViewState();
  void persistNotes();
  if (notifyToast) showToast('已退出对比，恢复单画面');
}

function hydrateSession(payload: SessionPayload | undefined) {
  if (!payload) return;
  state.mediaOrigin = payload.mediaOrigin || state.mediaOrigin;
  state.token = payload.token || state.token;
  if (payload.conversationId) state.conversationId = payload.conversationId;
  if (payload.artifactsDir) state.artifactsDir = payload.artifactsDir;
  if (Array.isArray(payload.recentVideos)) state.recentVideos = payload.recentVideos;
  if (Array.isArray(payload.activeSessions)) state.activeSessions = payload.activeSessions;

  // Per-conversation isolation (Antigravity MCP App mode only): if the panel was opened with empty {}
  // AND this conversation already pinned its own video in viewState, automatically restore THIS conversation's video!
  if (!IS_WEB_MODE && payload.explicitOpen === false) {
    if (!state.savedViewVideoPath) {
      try {
        const ctxSaved = (app.getHostContext() as Record<string, unknown> | undefined)?.viewState as
          | { version?: number; videoPath?: string; compareVideoPath?: string }
          | undefined;
        if (ctxSaved?.version === 1 && typeof ctxSaved.videoPath === 'string' && ctxSaved.videoPath) {
          state.savedViewVideoPath = ctxSaved.videoPath;
          state.savedViewComparePath = typeof ctxSaved.compareVideoPath === 'string' ? ctxSaved.compareVideoPath : '';
        }
      } catch {
        // ignore if called before connect
      }
    }
    if (state.savedViewVideoPath && payload.video?.path !== state.savedViewVideoPath) {
      const pinnedPath = state.savedViewVideoPath;
      state.savedViewVideoPath = ''; // prevent loop if file was deleted
      callBackend('app_load_video', { videoPath: pinnedPath, clearCompare: true })
        .then((res) => {
          if (!res.isError) {
            hydrateSession(res.structuredContent as SessionPayload | undefined);
          }
        })
        .catch(() => {});
      return;
    }
  }

  if (payload.empty || !payload.video) {
    state.video = null;
    state.compareVideo = null;
    state.notes = [];
    emptyStage.classList.add('show');
    emptyPrism3d.start();
    videoTitleEl.textContent = 'DADA Video Review';
    videoSpecsEl.textContent = '尚未加载视频 · 点击右上角「视频」选择';
    renderSessionStrip();
    renderNotes();
    return;
  }

  emptyStage.classList.remove('show');
  emptyPrism3d.stop();
  refreshPopover.classList.remove('show');
  state.sessionId = payload.sessionId || payload.video.id;
  state.episodeId = payload.episodeId || '';
  state.openedAt = payload.openedAt || new Date().toISOString();
  state.video = payload.video;
  state.compareVideo = payload.compareVideo || null;
  state.notes = Array.isArray(payload.notes) ? payload.notes : [];
  state.activeNoteId = '';
  state.awaitingRevision = false;
  setRefreshUpdateHint('');
  setPendingBox(null);
  setDrawMode(false);

  videoTitleEl.textContent = payload.video.title || payload.video.name;

  if (mainVideo.src !== payload.video.url) {
    mainVideo.src = payload.video.url;
    mainVideo.load();
  }

  if (state.compareVideo) {
    comparePane.classList.remove('hidden');
    mainLabel.classList.remove('hidden');
    compareLabel.textContent = state.compareVideo.title || '参考原片';
    mainLabel.textContent = `当前: ${payload.video.title || payload.video.name}`;
    compareAudioBar.classList.add('show');
    btnCompare.classList.add('active');
    btnCompare.innerHTML = `${ICONS.close}<span class="btn-label">退出对比</span>`;
    btnCompare.title = '点击退出对比模式，恢复单画面';
    if (compareVideo.src !== state.compareVideo.url) {
      compareVideo.src = state.compareVideo.url;
      compareVideo.load();
    }
  } else {
    comparePane.classList.add('hidden');
    mainLabel.classList.add('hidden');
    compareAudioBar.classList.remove('show');
    btnCompare.classList.remove('active');
    btnCompare.innerHTML = `${ICONS.compare}<span class="btn-label">对比</span>`;
    btnCompare.title = '加载参考视频做对比（横版上下 / 竖版左右）';
    compareVideo.pause();
    compareVideo.removeAttribute('src');
    compareVideo.load();
  }

  applyVideoOrientationLayout(payload.video.width, payload.video.height);
  applyPlaybackRate();
  applyCompareAudio();
  renderSessionStrip();
  renderNotes();
  updateTimeUI();
  void saveConversationViewState();
}

// Register MCP App handlers BEFORE connect()
app.ontoolinput = () => {
  videoSpecsEl.textContent = '正在加载审片视频…';
};

app.ontoolresult = (result) => {
  const sc = (result as { structuredContent?: SessionPayload })?.structuredContent;
  if (sc) hydrateSession(sc);
};

app.onhostcontextchanged = (hostCtx) => {
  // Keep locked neutral darkroom surfaces so host light theme never shifts video perception
  applyDocumentTheme('dark');
  if (hostCtx.styles?.css?.fonts) applyHostFonts(hostCtx.styles.css.fonts);
};

// ---------- Event Wiring ----------

mainVideo.addEventListener('loadedmetadata', () => {
  if (state.video) {
    if (mainVideo.videoWidth) state.video.width = mainVideo.videoWidth;
    if (mainVideo.videoHeight) state.video.height = mainVideo.videoHeight;
    if (Number.isFinite(mainVideo.duration) && mainVideo.duration > 0) {
      state.video.durationSec = Number(mainVideo.duration.toFixed(3));
    }
  }
  applyVideoOrientationLayout(mainVideo.videoWidth, mainVideo.videoHeight);
  renderTimelineMarkers();
  updateTimeUI();
});

mainVideo.addEventListener('play', () => {
  btnPlay.innerHTML = ICONS.pause;
  audioOrb3d.resumeIfNeeded();
  if (state.activeNoteId) {
    state.activeNoteId = '';
    renderNotes();
  }
  drawOverlay();
});
mainVideo.addEventListener('pause', () => { btnPlay.innerHTML = ICONS.play; updateTimeUI(); });
mainVideo.addEventListener('timeupdate', () => {
  updateTimeUI();
  if (state.compareVideo && compareVideo.src && !mainVideo.paused) {
    if (Math.abs(compareVideo.currentTime - mainVideo.currentTime) > 0.15) {
      compareVideo.currentTime = Math.min(mainVideo.currentTime, compareVideo.duration || mainVideo.currentTime);
    }
  }
});
mainVideo.addEventListener('seeked', () => updateTimeUI());
compareVideo.addEventListener('loadedmetadata', () => {
  if (state.compareVideo) {
    if (compareVideo.videoWidth) state.compareVideo.width = compareVideo.videoWidth;
    if (compareVideo.videoHeight) state.compareVideo.height = compareVideo.videoHeight;
  }
  updateAdaptiveLayout();
});
window.addEventListener('resize', () => updateAdaptiveLayout());
if (typeof ResizeObserver !== 'undefined') {
  const rootRo = new ResizeObserver(() => updateAdaptiveLayout());
  rootRo.observe(document.documentElement);
  const stageRo = new ResizeObserver(() => fitVideoStage());
  stageRo.observe(stageWrap);
}

// Interactive Split Resizer (drag to adjust Video vs Notes proportion; double-click to reset auto-fit)
let isResizingSplit = false;
splitResizer.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  isResizingSplit = true;
  splitResizer.classList.add('dragging');
  splitResizer.setPointerCapture?.(ev.pointerId);
});
window.addEventListener('pointermove', (ev) => {
  if (!isResizingSplit) return;
  const rect = workspaceEl.getBoundingClientRect();
  if (document.body.dataset.layout === 'row') {
    const pct = Math.max(30, Math.min(74, ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 100));
    state.userSplitColPct = pct;
    leftColEl.style.setProperty('--split-col-w', `${pct.toFixed(1)}%`);
  } else {
    const maxPct =
      document.body.dataset.compare === 'true' && document.body.dataset.compareLayout === 'stack'
        ? 80
        : 74;
    const pct = Math.max(24, Math.min(maxPct, ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 100));
    state.userSplitRowPct = pct;
    leftColEl.style.setProperty('--split-row-h', `${pct.toFixed(1)}%`);
  }
  fitVideoStage();
});
window.addEventListener('pointerup', () => {
  if (!isResizingSplit) return;
  isResizingSplit = false;
  splitResizer.classList.remove('dragging');
});
splitResizer.addEventListener('dblclick', () => {
  state.userSplitRowPct = null;
  state.userSplitColPct = null;
  updateAdaptiveLayout();
  showToast('已恢复自动适配比例');
});

// Timeline scrubbing + Hover Timecode / Marker Preview Tooltip
let isScrubbing = false;
function scrubFromEvent(ev: MouseEvent) {
  const rect = timelineRail.getBoundingClientRect();
  const ratio = Math.min(1, Math.max(0, (ev.clientX - rect.left) / Math.max(1, rect.width)));
  seekBoth(ratio * getDuration());
}
timelineTrack.addEventListener('mousedown', (ev) => {
  if ((ev.target as HTMLElement).classList.contains('t-marker')) return;
  if (state.activeNoteId) {
    state.activeNoteId = '';
    renderNotes();
  }
  isScrubbing = true;
  scrubFromEvent(ev);
});
timelineTrack.addEventListener('pointermove', (ev) => {
  const rect = timelineRail.getBoundingClientRect();
  const dur = getDuration();
  if (!rect.width) return;
  const rawX = Math.min(rect.width, Math.max(0, ev.clientX - rect.left));
  const clampedX = Math.min(rect.width - 54, Math.max(54, rawX));
  timelineHoverTip.style.left = `${clampedX.toFixed(1)}px`;

  const marker = (ev.target as HTMLElement)?.closest('.t-marker') as HTMLElement | null;
  if (marker?.dataset.noteIdx) {
    const tc = marker.dataset.noteTc || '00:00.000';
    const snip = marker.dataset.noteText || '';
    timelineHoverTip.textContent = '';
    const strong = document.createElement('span');
    strong.textContent = `#${marker.dataset.noteIdx} · ${tc}`;
    timelineHoverTip.appendChild(strong);
    if (snip) {
      const span = document.createElement('span');
      span.className = 'tip-note';
      span.textContent = snip;
      timelineHoverTip.appendChild(span);
    }
  } else {
    const ratio = rawX / rect.width;
    const sec = dur > 0 ? ratio * dur : 0;
    const frame = Math.round(sec * getFps());
    timelineHoverTip.textContent = `${formatTimecode(sec)} · F#${frame}`;
  }
  timelineHoverTip.classList.add('show');
});
timelineTrack.addEventListener('pointerleave', () => {
  timelineHoverTip.classList.remove('show');
});
window.addEventListener('mousemove', (ev) => {
  if (isScrubbing) scrubFromEvent(ev);
});
window.addEventListener('mouseup', () => { isScrubbing = false; });

// Canvas bounding box drawing
overlayCanvas.addEventListener('mousedown', (ev) => {
  if (!state.drawMode) return;
  const rect = overlayCanvas.getBoundingClientRect();
  const { ox, oy, rw, rh } = getRenderedVideoRect();
  const x = Math.min(ox + rw, Math.max(ox, ev.clientX - rect.left));
  const y = Math.min(oy + rh, Math.max(oy, ev.clientY - rect.top));
  state.isDraggingBox = true;
  state.dragStart = { x, y };
  state.dragCurr = { x, y };
  drawOverlay();
});

window.addEventListener('mousemove', (ev) => {
  if (!state.isDraggingBox) return;
  const rect = overlayCanvas.getBoundingClientRect();
  const { ox, oy, rw, rh } = getRenderedVideoRect();
  state.dragCurr = {
    x: Math.min(ox + rw, Math.max(ox, ev.clientX - rect.left)),
    y: Math.min(oy + rh, Math.max(oy, ev.clientY - rect.top)),
  };
  drawOverlay();
});

window.addEventListener('mouseup', () => {
  if (!state.isDraggingBox) return;
  state.isDraggingBox = false;
  const { ox, oy, rw, rh, vw, vh } = getRenderedVideoRect();
  const x1 = Math.min(state.dragStart.x, state.dragCurr.x);
  const y1 = Math.min(state.dragStart.y, state.dragCurr.y);
  const w = Math.abs(state.dragCurr.x - state.dragStart.x);
  const h = Math.abs(state.dragCurr.y - state.dragStart.y);
  if (w < 8 || h < 8) {
    drawOverlay();
    return;
  }
  const nx = Math.max(0, Math.min(1, (x1 - ox) / rw));
  const ny = Math.max(0, Math.min(1, (y1 - oy) / rh));
  const nw = Math.max(0.005, Math.min(1 - nx, w / rw));
  const nh = Math.max(0.005, Math.min(1 - ny, h / rh));
  const box: BoxRect = {
    nx: Number(nx.toFixed(4)),
    ny: Number(ny.toFixed(4)),
    nw: Number(nw.toFixed(4)),
    nh: Number(nh.toFixed(4)),
    px: Math.round(nx * vw),
    py: Math.round(ny * vh),
    pw: Math.round(nw * vw),
    ph: Math.round(nh * vh),
  };
  setPendingBox(box);
  setDrawMode(false);
  noteInput.focus();
});

// Transport Buttons
btnPlay.addEventListener('click', togglePlay);
$('btnPrevSec').addEventListener('click', () => { mainVideo.pause(); seekBoth((mainVideo.currentTime || 0) - 1); });
$('btnNextSec').addEventListener('click', () => { mainVideo.pause(); seekBoth((mainVideo.currentTime || 0) + 1); });
$('btnPrevFrame').addEventListener('click', () => stepFrames(-1));
$('btnNextFrame').addEventListener('click', () => stepFrames(1));
btnSpeed.addEventListener('click', () => {
  state.speedIdx = (state.speedIdx + 1) % SPEEDS.length;
  applyPlaybackRate();
});
btnDraw.addEventListener('click', () => setDrawMode(!state.drawMode));
btnAudioPass.addEventListener('click', () => toggleAudioCurtain());
$('btnExitAudioCurtain').addEventListener('click', () => toggleAudioCurtain(false));
btnHearMain.addEventListener('click', () => { state.compareAudioSource = 'main'; applyCompareAudio(); });
btnHearCompare.addEventListener('click', () => { state.compareAudioSource = 'compare'; applyCompareAudio(); });
$('btnClearCompare').addEventListener('click', () => {
  exitCompareMode(true);
});

// Category pills & filter tabs
document.querySelectorAll<HTMLButtonElement>('#catRow .cat-pill').forEach((btn) => {
  btn.addEventListener('click', () => selectCategory(btn.dataset.cat as NoteCategory));
});
document.querySelectorAll<HTMLButtonElement>('#filterTabs .filter-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    state.filterCat = (btn.dataset.filter || 'all') as 'all' | NoteCategory;
    document.querySelectorAll('#filterTabs .filter-tab').forEach((x) => x.classList.remove('active'));
    btn.classList.add('active');
    syncPillSlider(filterTabsEl, btn, filterSlider);
    renderNotes();
  });
});

$('btnClearBox').addEventListener('click', () => setPendingBox(null));

// Add Note
async function submitNote() {
  const text = noteInput.value.trim();
  if (!text) {
    noteInput.focus();
    showToast('请先输入修改意见');
    return;
  }
  if (!state.video) {
    showToast('请先加载视频');
    return;
  }

  const cat = state.selectedCat;
  const timeSec = cat === 'global' ? 0 : Number((mainVideo.currentTime || 0).toFixed(3));
  const frame = cat === 'global' ? 0 : Math.round(timeSec * getFps());
  const timecode = cat === 'global' ? 'GLOBAL' : formatTimecode(timeSec);
  const noteId = `n_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const box = cat === 'global' ? null : state.pendingBox;
  const noteIdx = state.notes.length + 1;

  const newNote: ReviewNote = {
    id: noteId,
    category: cat,
    timeSec,
    timecode,
    frame,
    text,
    box,
    createdAt: new Date().toISOString(),
  };

  // Capture annotated PNG frame (for boxed or visual notes)
  let snapDataUrl: string | null = null;
  if (cat !== 'global' && (box || cat === 'fix' || cat === 'feel')) {
    snapDataUrl = captureAnnotatedFramePng(box, noteIdx, cat, timecode);
  }

  state.notes.push(newNote);
  state.activeNoteId = '';
  noteInput.value = '';
  noteInput.blur();
  setPendingBox(null);
  renderNotes();
  drawOverlay();

  if (snapDataUrl && state.sessionId) {
    try {
      const snapRes = await callBackend('app_save_snapshot', {
        sessionId: state.sessionId,
        noteId,
        dataUrl: snapDataUrl,
      });
      const snapSc = (snapRes as { structuredContent?: { filePath?: string; previewUrl?: string } }).structuredContent;
      if (snapSc?.filePath) {
        newNote.snapshotPath = snapSc.filePath;
        newNote.snapshotUrl = snapSc.previewUrl;
        renderNotes();
      }
    } catch {
      // non-fatal
    }
  }

  await persistNotes();
  // Sync badge count on top session strip
  const curChip = state.activeSessions.find((s) => s.sessionId === state.sessionId);
  if (curChip) {
    curChip.notesCount = state.notes.length;
    curChip.isFreshRender = false;
    renderSessionStrip();
  }
  showToast(`已记录第 ${noteIdx} 条意见`);
}

$('btnAddNote').addEventListener('click', submitNote);
noteInput.addEventListener('keydown', (ev) => {
  if (ev.isComposing || ev.keyCode === 229) return;
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    void submitNote();
  }
});

$('btnClearAll').addEventListener('click', async () => {
  if (!state.notes.length) return;
  state.notes = [];
  state.activeNoteId = '';
  renderNotes();
  drawOverlay();
  await persistNotes();
  const curChip = state.activeSessions.find((s) => s.sessionId === state.sessionId);
  if (curChip) {
    curChip.notesCount = 0;
    renderSessionStrip();
  }
  showToast('已清空当前视频意见');
});

// Delivery Buttons (Send to Chat / Attach Context / Copy)
btnSendChat.addEventListener('click', async () => {
  if (!state.notes.length) return;
  const prompt = buildSmartRevisionPrompt();
  if (IS_WEB_MODE) {
    try {
      btnSendChat.disabled = true;
      await callBackend('app_submit_review', {
        sessionId: state.sessionId,
        videoPath: state.video?.path || '',
        title: state.video?.title || '',
        episodeId: state.episodeId || '',
        promptText: prompt,
        notes: state.notes,
      });
      await copyToClipboard(prompt);
      state.awaitingRevision = true;
      showToast(`已复制审片意见并存盘，回 ${WEB_CLIENT_LABEL} 粘贴发送`);
    } catch {
      await copyToClipboard(prompt);
      showToast(`已复制到剪贴板！请回 ${WEB_CLIENT_LABEL} 粘贴发送`);
    } finally {
      btnSendChat.disabled = !state.notes.length;
    }
    return;
  }
  try {
    btnSendChat.disabled = true;
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: prompt }],
    });
    if (res?.isError) {
      showToast('宿主拒绝发送，已改用复制提示词');
      await copyToClipboard(prompt);
    } else {
      state.awaitingRevision = true;
      showToast('已发送到对话，改好后右侧将自动刷新');
    }
  } catch {
    await copyToClipboard(prompt);
    showToast('已复制到剪贴板，可直接粘贴发送');
  } finally {
    btnSendChat.disabled = !state.notes.length;
  }
});

btnAttachCtx.addEventListener('click', async () => {
  if (!state.notes.length) return;
  const prompt = buildSmartRevisionPrompt();
  try {
    await app.updateModelContext({
      content: [
        {
          type: 'text',
          text: prompt,
          // Antigravity pill metadata
          _meta: {
            'com.google.antigravity/ui': {
              label: `审片修改意见 (${state.notes.length} 条)`,
              description: state.video?.title || 'DADA Video Review',
            },
          },
        } as never,
      ],
    });
    showToast(`已将 ${state.notes.length} 条意见附到下条消息`);
  } catch {
    await copyToClipboard(prompt);
    showToast('已复制提示词到剪贴板');
  }
});

async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

btnCopyPrompt.addEventListener('click', async () => {
  if (!state.notes.length) return;
  await copyToClipboard(buildSmartRevisionPrompt());
  showToast(`已复制 ${state.notes.length} 条结构化修改意见`);
});

// Video Switcher / Compare Drawer
function formatShortTime(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

async function askOwningChatToOpenLatest() {
  refreshPopover.classList.remove('show');
  videoDrawer.classList.remove('show');
  if (!state.canSendMessage) {
    showToast('当前视图不支持直接发消息，请在列表点选视频');
    return;
  }
  try {
    const res = await app.sendMessage({
      role: 'user',
      content: [
        {
          type: 'text',
          text: '请立即调用 `dada-video-review_review` 的 `open_video_review` 把本对话最新的成片/审片视频（只传单个最新 `videoPath`，不要开对比）打开在右侧分屏。',
        },
      ],
    });
    if (res?.isError) showToast('宿主拒绝发送，请直接从列表选择视频');
    else showToast('已通知左侧当前对话推送最新视频…');
  } catch {
    showToast('发送失败，请从「视频」列表点选');
  }
}

function showRefreshPopover(sessions: ActiveSessionItem[]) {
  const others = (sessions || []).filter((s) => !state.video || s.videoPath !== state.video.path).slice(0, 5);
  refreshPopList.innerHTML = '';

  if (!IS_WEB_MODE && state.canSendMessage) {
    const askBtn = document.createElement('button');
    askBtn.className = 'refresh-pop-btn ask-chat';
    askBtn.innerHTML = `${ICONS.sync}<span>拉取左侧本对话最新视频</span>`;
    askBtn.addEventListener('click', () => void askOwningChatToOpenLatest());
    refreshPopList.appendChild(askBtn);
  }

  for (const s of others) {
    const btn = document.createElement('button');
    btn.className = 'refresh-pop-btn';
    const t = formatShortTime(s.openedAt || s.updatedAt);
    btn.textContent = `${s.title}${t ? ` (${t})` : ''}`;
    btn.title = `${s.title}\n${s.videoPath}`;
    btn.addEventListener('click', async () => {
      refreshPopover.classList.remove('show');
      state.drawerTarget = 'main';
      await loadPickedPath(s.videoPath);
    });
    refreshPopList.appendChild(btn);
  }

  refreshPopover.classList.add('show');
}

function renderRecentList() {
  const q = recentSearchInput.value.trim().toLowerCase();
  recentList.innerHTML = '';

  // 1. Show AI-pushed active review sessions from all parallel conversations FIRST!
  const pushedSessions = (state.activeSessions || []).filter((s) => {
    if (!q) return true;
    return s.title.toLowerCase().includes(q) || s.videoPath.toLowerCase().includes(q);
  });

  if (pushedSessions.length > 0) {
    const sec1 = document.createElement('div');
    sec1.className = 'drawer-sec-title';
    sec1.innerHTML = `${ICONS.pin}<span>各对话最近推送的审片视频</span>`;
    recentList.appendChild(sec1);

    for (const s of pushedSessions) {
      const isCur = Boolean(state.video && s.videoPath === state.video.path);
      const btn = document.createElement('button');
      btn.className = 'recent-item spotlight';
      if (isCur) btn.style.borderColor = 'var(--accent)';
      const t = formatShortTime(s.openedAt || s.updatedAt);
      const badge = isCur ? '当前' : s.notesCount > 0 ? `${s.notesCount}条意见` : '待审';
      btn.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div class="recent-name"></div>
          <div class="recent-sub"></div>
        </div>
        <span class="recent-sub">${t} · ${badge}</span>
      `;
      (btn.querySelector('.recent-name') as HTMLDivElement).textContent = s.title;
      (btn.querySelector('.recent-sub') as HTMLDivElement).textContent = s.videoPath.split('/').slice(-2).join('/');
      attachSpotlight(btn);
      btn.addEventListener('click', () => loadPickedPath(s.videoPath));
      recentList.appendChild(btn);
    }
  }

  // 2. Show disk-scanned recent videos below (deduplicated against pushed sessions)
  const seenPaths = new Set(pushedSessions.map((s) => s.videoPath));
  const filtered = state.recentVideos.filter((v) => {
    if (seenPaths.has(v.path)) return false;
    return !q || v.name.toLowerCase().includes(q) || v.folder.toLowerCase().includes(q);
  });

  if (filtered.length > 0) {
    const sec2 = document.createElement('div');
    sec2.className = 'drawer-sec-title';
    sec2.style.marginTop = '8px';
    sec2.innerHTML = `${ICONS.disk}<span>磁盘最近渲染文件</span>`;
    recentList.appendChild(sec2);

    for (const item of filtered) {
      const btn = document.createElement('button');
      btn.className = 'recent-item spotlight';
      btn.innerHTML = `
        <div style="min-width:0;flex:1;">
          <div class="recent-name"></div>
          <div class="recent-sub"></div>
        </div>
        <span class="recent-sub">${item.sizeMB}MB</span>
      `;
      (btn.querySelector('.recent-name') as HTMLDivElement).textContent = item.name;
      (btn.querySelector('.recent-sub') as HTMLDivElement).textContent = item.folder;
      attachSpotlight(btn);
      btn.addEventListener('click', () => loadPickedPath(item.path));
      recentList.appendChild(btn);
    }
  }

  if (!pushedSessions.length && !filtered.length) {
    recentList.innerHTML = `<div class="notes-empty" style="padding:14px;">没有找到匹配的本地视频，请直接粘贴路径、点「浏览…」或点上方「同步本对话视频」。</div>`;
  }
}

async function openVideoDrawer(target: 'main' | 'compare') {
  state.drawerTarget = target;
  drawerTitle.textContent = target === 'compare' ? '选择参考视频（横版上下 / 竖版左右对比）' : '切换审片视频';
  btnAskChatFromDrawer.style.display = !IS_WEB_MODE && target === 'main' && state.canSendMessage ? '' : 'none';
  manualPathInput.value = '';
  videoDrawer.classList.add('show');
  renderRecentList();
  try {
    const res = await callBackend('app_refresh_latest', {
      currentVideoPath: state.video?.path || '',
      currentMtimeMs: state.video?.mtimeMs || 0,
      peekOnly: true,
    });
    const sc = res.structuredContent as { recentVideos?: RecentVideo[]; activeSessions?: ActiveSessionItem[] } | undefined;
    if (sc?.activeSessions) state.activeSessions = sc.activeSessions;
    if (sc?.recentVideos) state.recentVideos = sc.recentVideos;
    renderRecentList();
  } catch {
    // ignore
  }
}

async function loadPickedPath(filePath: string) {
  const cleaned = filePath.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return;
  videoDrawer.classList.remove('show');
  try {
    const args: Record<string, unknown> =
      state.drawerTarget === 'compare' && state.video
        ? {
            videoPath: state.video.path,
            title: state.video.title,
            compareVideoPath: cleaned,
            conversationId: state.conversationId || undefined,
            artifactsDir: state.artifactsDir || undefined,
          }
        : {
            videoPath: cleaned,
            clearCompare: true,
            conversationId: state.conversationId || undefined,
            artifactsDir: state.artifactsDir || undefined,
          };
    const res = await callBackend('app_load_video', args);
    if (res.isError) {
      showToast(`加载失败: ${res.content?.[0]?.text || ''}`);
      return;
    }
    hydrateSession(res.structuredContent as SessionPayload | undefined);
    showToast(
      state.drawerTarget === 'compare'
        ? getCompareLayout() === 'stack'
          ? '已开启上下对比模式（横版）'
          : '已开启左右对比模式（竖版）'
        : '已切换视频'
    );
  } catch (err) {
    showToast(`加载失败: ${String(err)}`);
  }
}

$('btnSwitchVideo').addEventListener('click', () => openVideoDrawer('main'));
$('btnEmptyOpen').addEventListener('click', () => openVideoDrawer('main'));
btnCompare.addEventListener('click', async () => {
  if (state.compareVideo) {
    exitCompareMode(true);
    return;
  }
  await openVideoDrawer('compare');
});

function setRefreshUpdateHint(newName: string) {
  state.pendingUpdateName = newName;
  if (newName) {
    btnRefresh.classList.add('has-update');
    btnRefresh.innerHTML = `<span class="spin-icon">${ICONS.sparkle}</span><span class="btn-label">新版</span>`;
    btnRefresh.title = `检测到新改好的视频：${newName}（点击立即切换）`;
  } else {
    btnRefresh.classList.remove('has-update');
    btnRefresh.innerHTML = `<span class="spin-icon">${ICONS.refresh}</span><span class="btn-label">刷新</span>`;
    btnRefresh.title = '检查并加载同项目最新修改好的视频版本 (快捷键 R)';
  }
}

async function refreshLatestVideo(silentAuto = false) {
  if (btnRefresh.classList.contains('spinning')) return;
  btnRefresh.classList.add('spinning');
  btnRefresh.disabled = true;
  const prevTime = mainVideo.currentTime || 0;
  try {
    const res = await callBackend('app_refresh_latest', {
      currentVideoPath: state.video?.path || '',
      currentTitle: state.video?.title || '',
      currentMtimeMs: state.video?.mtimeMs || 0,
      currentOpenedAt: state.openedAt || '',
      episodeId: state.episodeId || '',
      compareModeActive: Boolean(state.compareVideo),
      currentComparePath: state.compareVideo?.path || '',
      conversationId: state.conversationId || undefined,
      artifactsDir: state.artifactsDir || undefined,
    });
    if (res.isError) {
      if (!silentAuto) showToast(`刷新失败: ${(res.content?.[0] as { text?: string })?.text || ''}`);
      return;
    }
    const sc = (res as {
      structuredContent?: {
        status?: 'upgraded' | 'reloaded_same' | 'rendering' | 'up_to_date';
        newName?: string;
        renderingName?: string;
        shiftedCompare?: boolean;
        payload?: SessionPayload;
        activeSessions?: ActiveSessionItem[];
        recentVideos?: RecentVideo[];
      };
    }).structuredContent;

    if (!sc) return;
    if (sc.status === 'upgraded' && sc.payload) {
      hydrateSession(sc.payload);
      showToast(
        sc.shiftedCompare
          ? `${silentAuto ? '自动' : '已'}切换新版本：${sc.newName}（上一版已移至${getCompareLayout() === 'stack' ? '上方' : '左侧'}对比）`
          : `${silentAuto ? '自动' : '已'}加载新版本：${sc.newName}`
      );
    } else if (sc.status === 'reloaded_same' && sc.payload) {
      hydrateSession(sc.payload);
      const restoreSeek = () => {
        if (prevTime > 0 && prevTime < getDuration()) seekBoth(prevTime);
        mainVideo.removeEventListener('loadedmetadata', restoreSeek);
      };
      mainVideo.addEventListener('loadedmetadata', restoreSeek);
      showToast(`已重新加载更新后的视频：${sc.newName}`);
    } else if (sc.status === 'rendering') {
      if (sc.activeSessions) state.activeSessions = sc.activeSessions;
      if (sc.recentVideos) state.recentVideos = sc.recentVideos;
      renderSessionStrip();
      if (!silentAuto) showToast(`新版本 ${sc.renderingName} 正在导出中，请稍后再点刷新`);
    } else {
      if (sc.activeSessions) state.activeSessions = sc.activeSessions;
      if (sc.recentVideos) state.recentVideos = sc.recentVideos;
      renderSessionStrip();
      if (!silentAuto) {
        const hasOthers = (state.activeSessions || []).some((s) => !state.video || s.videoPath !== state.video.path);
        if (hasOthers || state.canSendMessage) {
          showRefreshPopover(state.activeSessions || []);
        } else {
          showToast('当前已是最新版');
        }
      }
    }
  } catch (err) {
    if (!silentAuto) showToast(`刷新出错: ${String(err)}`);
  } finally {
    btnRefresh.classList.remove('spinning');
    btnRefresh.disabled = false;
  }
}

async function pollForNewRevision() {
  if (!state.hasConnected || !state.video || document.hidden || state.isPeeking || btnRefresh.classList.contains('spinning')) {
    return;
  }
  state.isPeeking = true;
  try {
    const res = await callBackend('app_refresh_latest', {
      currentVideoPath: state.video.path,
      currentTitle: state.video.title,
      currentMtimeMs: state.video.mtimeMs || 0,
      currentOpenedAt: state.openedAt || '',
      episodeId: state.episodeId || '',
      compareModeActive: Boolean(state.compareVideo),
      currentComparePath: state.compareVideo?.path || '',
      peekOnly: true,
      conversationId: state.conversationId || undefined,
      artifactsDir: state.artifactsDir || undefined,
    });
    const sc = (res as {
      structuredContent?: {
        status?: 'available' | 'rendering' | 'up_to_date';
        newName?: string;
        activeSessions?: ActiveSessionItem[];
        recentVideos?: RecentVideo[];
      };
    }).structuredContent;
    if (!sc) return;
    if (sc.activeSessions) {
      state.activeSessions = sc.activeSessions;
      renderSessionStrip();
    }
    if (sc.status === 'available' && sc.newName) {
      const isUserBusy =
        !mainVideo.paused ||
        state.drawMode ||
        state.isDraggingBox ||
        Boolean(state.pendingBox) ||
        noteInput.value.trim().length > 0;
      if (!isUserBusy && state.awaitingRevision) {
        state.isPeeking = false;
        await refreshLatestVideo(true);
        return;
      }
      setRefreshUpdateHint(sc.newName);
    }
  } catch {
    // quiet background check
  } finally {
    state.isPeeking = false;
  }
}

window.setInterval(() => {
  void pollForNewRevision();
}, 6000);

btnRefresh.addEventListener('click', () => void refreshLatestVideo(false));
$('btnCloseRefreshPop').addEventListener('click', () => refreshPopover.classList.remove('show'));
btnAskChatFromDrawer.addEventListener('click', () => void askOwningChatToOpenLatest());
$('btnCloseDrawer').addEventListener('click', () => videoDrawer.classList.remove('show'));
videoDrawer.addEventListener('click', (ev) => {
  if (ev.target === videoDrawer) videoDrawer.classList.remove('show');
});
$('btnLoadManualPath').addEventListener('click', () => loadPickedPath(manualPathInput.value));
manualPathInput.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') loadPickedPath(manualPathInput.value);
});
recentSearchInput.addEventListener('input', renderRecentList);
$('btnRefreshRecent').addEventListener('click', () => openVideoDrawer(state.drawerTarget));
$('btnFinderPick').addEventListener('click', async () => {
  try {
    const res = await callBackend('app_pick_local_file', {
      prompt: state.drawerTarget === 'compare' ? '选择参考对比视频' : '选择要审片的视频',
    });
    const sc = (res as { structuredContent?: { cancelled?: boolean; path?: string } }).structuredContent;
    if (sc && !sc.cancelled && sc.path) {
      await loadPickedPath(sc.path);
    }
  } catch {
    showToast('无法调起访达，请直接粘贴路径');
  }
});

btnShortcuts.addEventListener('click', () => shortcutsModal.classList.toggle('show'));
$('btnCloseShortcuts').addEventListener('click', () => shortcutsModal.classList.remove('show'));
shortcutsModal.addEventListener('click', (ev) => {
  if (ev.target === shortcutsModal) shortcutsModal.classList.remove('show');
});

// ---------- GitHub Update Check & Modal ----------
const DISMISSED_VER_KEY = 'dada_review_dismissed_ver';
let latestUpdateInfo: UpdateInfo | null = null;
let updateCheckInFlight = false;

function readDismissedVersion(): string {
  try {
    return window.localStorage?.getItem(DISMISSED_VER_KEY) || '';
  } catch {
    return '';
  }
}

function saveDismissedVersion(ver: string) {
  try {
    window.localStorage?.setItem(DISMISSED_VER_KEY, ver);
  } catch {
    // ignore storage restrictions in sandboxed iframes
  }
}

function populateUpdateModal(info: UpdateInfo) {
  updateVersionBadge.textContent = `v${info.currentVersion} → v${info.latestVersion}`;
  updateRepoLink.href = info.repoUrl || 'https://github.com/ccc414719618-dotcom/dada-video-review';
  updateCmdCode.textContent = info.updateCmd;
  updateCmdCode.title = info.updateCmd;
  btnSendUpdateToAgent.style.display = !IS_WEB_MODE && state.canSendMessage ? '' : 'none';
}

async function checkAppUpdate(manual = false) {
  if (updateCheckInFlight) return;
  updateCheckInFlight = true;
  if (manual) {
    btnManualCheckUpdate.disabled = true;
    btnManualCheckUpdate.textContent = '检查中…';
  }
  try {
    const res = await callBackend('app_check_update', { force: manual });
    const info = res.structuredContent as UpdateInfo | undefined;
    if (!info) {
      if (manual) showToast('检查更新失败，请稍后再试');
      return;
    }
    latestUpdateInfo = info;
    appVersionText.textContent = `DADA Video Review v${info.currentVersion}`;
    const dismissed = readDismissedVersion();
    const shouldShowBadge = info.hasUpdate && (manual || dismissed !== info.latestVersion);
    if (shouldShowBadge) {
      appUpdateLabel.textContent = `v${info.latestVersion}`;
      btnAppUpdate.title = `发现新版本 v${info.latestVersion}（当前 v${info.currentVersion}），点击查看更新方式`;
      btnAppUpdate.classList.remove('hidden');
      populateUpdateModal(info);
      if (manual) {
        shortcutsModal.classList.remove('show');
        updateModal.classList.add('show');
      }
    } else {
      if (!info.hasUpdate) btnAppUpdate.classList.add('hidden');
      if (manual) {
        showToast(
          info.disabled
            ? `已关闭自动检查更新（当前 v${info.currentVersion}）`
            : info.offline
              ? '暂时无法连接 GitHub 检查更新'
              : `当前已是最新版本 (v${info.currentVersion})`
        );
      }
    }
  } catch {
    if (manual) showToast('暂时无法连接 GitHub 检查更新');
  } finally {
    updateCheckInFlight = false;
    if (manual) {
      btnManualCheckUpdate.disabled = false;
      btnManualCheckUpdate.textContent = '检查更新';
    }
  }
}

btnAppUpdate.addEventListener('click', () => {
  if (latestUpdateInfo) populateUpdateModal(latestUpdateInfo);
  updateModal.classList.add('show');
});
$('btnCloseUpdate').addEventListener('click', () => updateModal.classList.remove('show'));
updateModal.addEventListener('click', (ev) => {
  if (ev.target === updateModal) updateModal.classList.remove('show');
});
btnManualCheckUpdate.addEventListener('click', () => {
  void checkAppUpdate(true);
});
btnCopyUpdateCmd.addEventListener('click', async () => {
  if (!latestUpdateInfo) return;
  await copyToClipboard(latestUpdateInfo.updateCmd);
  showToast('已复制终端更新命令');
});
btnCopyUpdatePrompt.addEventListener('click', async () => {
  if (!latestUpdateInfo) return;
  await copyToClipboard(latestUpdateInfo.agentPrompt);
  showToast('已复制 AI 更新提示词，发给任意 Agent 即可');
});
btnSendUpdateToAgent.addEventListener('click', async () => {
  if (!latestUpdateInfo) return;
  const prompt = latestUpdateInfo.agentPrompt;
  try {
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: prompt }],
    });
    if (res?.isError) {
      await copyToClipboard(prompt);
      showToast('已复制更新提示词（请粘贴发送到对话）');
    } else {
      updateModal.classList.remove('show');
      showToast('已将更新指令发送到当前对话');
    }
  } catch {
    await copyToClipboard(prompt);
    showToast('已复制更新提示词（请粘贴发送到对话）');
  }
});
btnDismissUpdate.addEventListener('click', () => {
  if (!latestUpdateInfo) return;
  saveDismissedVersion(latestUpdateInfo.latestVersion);
  btnAppUpdate.classList.add('hidden');
  updateModal.classList.remove('show');
  showToast(`已跳过 v${latestUpdateInfo.latestVersion} 提醒`);
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    emptyPrism3d.stop();
    audioOrb3d.stop();
  } else {
    if (emptyStage.classList.contains('show')) emptyPrism3d.start();
    if (state.audioCurtain) audioOrb3d.start();
  }
});

// Keyboard shortcuts
window.addEventListener('keydown', (ev) => {
  const tag = (ev.target as HTMLElement)?.tagName;
  const isTyping = tag === 'TEXTAREA' || tag === 'INPUT';
  if (ev.key === 'Escape') {
    if (updateModal.classList.contains('show')) updateModal.classList.remove('show');
    else if (shortcutsModal.classList.contains('show')) shortcutsModal.classList.remove('show');
    else if (videoDrawer.classList.contains('show')) videoDrawer.classList.remove('show');
    else if (state.drawMode) setDrawMode(false);
    else if (state.pendingBox) setPendingBox(null);
    else if (state.activeNoteId) {
      state.activeNoteId = '';
      renderNotes();
      drawOverlay();
    }
    return;
  }
  if (isTyping) return;

  if (ev.key === '?') {
    ev.preventDefault();
    shortcutsModal.classList.toggle('show');
  } else if (ev.code === 'Space') {
    ev.preventDefault();
    togglePlay();
  } else if (ev.key === 'ArrowLeft') {
    ev.preventDefault();
    if (ev.shiftKey) { mainVideo.pause(); seekBoth((mainVideo.currentTime || 0) - 1); }
    else stepFrames(-1);
  } else if (ev.key === 'ArrowRight') {
    ev.preventDefault();
    if (ev.shiftKey) { mainVideo.pause(); seekBoth((mainVideo.currentTime || 0) + 1); }
    else stepFrames(1);
  } else if (ev.key === 'd' || ev.key === 'D') {
    ev.preventDefault();
    setDrawMode(!state.drawMode);
  } else if (ev.key === 'g' || ev.key === 'G') {
    ev.preventDefault();
    selectCategory('global');
    noteInput.focus();
  } else if (ev.key === 'a' || ev.key === 'A') {
    ev.preventDefault();
    toggleAudioCurtain();
  } else if (ev.key === 'r' || ev.key === 'R') {
    ev.preventDefault();
    void refreshLatestVideo();
  } else if (ev.key === '[') {
    state.speedIdx = Math.max(0, state.speedIdx - 1);
    applyPlaybackRate();
  } else if (ev.key === ']') {
    state.speedIdx = Math.min(SPEEDS.length - 1, state.speedIdx + 1);
    applyPlaybackRate();
  }
});

// ---------- Initialize Tactile Micro-Interactions ----------
attachSpotlight(composerCard);
attachTiltedCard(brandEmblem, 10);
attachTiltedCard(videoDrawerCard, 1.8);
attachTiltedCard(shortcutsCard, 1.8);
attachTiltedCard(updateCard, 1.8);
attachMagnetic(btnPlay, 2.0);
attachMagnetic($('btnEmptyOpen'), 2.5);
attachMagnetic(btnSendChat, 1.8);
renderTimelineTicks();
window.requestAnimationFrame(() => syncAllSliders());

// ---------- Boot (Standalone Web Studio Mode vs Antigravity MCP App Mode) ----------
(async () => {
  if (IS_WEB_MODE) {
    state.hasConnected = true;
    state.canSendMessage = true;
    state.canUpdateContext = false;
    state.canPersistViewState = false;
    btnAttachCtx.style.display = 'none';
    btnAskChatFromDrawer.style.display = 'none';
    btnSendChat.style.display = '';
    btnSendChat.innerHTML = `${ICONS.send}<span>提交审片意见</span>`;
    btnSendChat.title = `保存审片意见到收件箱并自动复制，回 ${WEB_CLIENT_LABEL} 粘贴或说「按审片意见改」`;
    document.title = `DADA Video Review (${WEB_CLIENT_LABEL})`;

    try {
      const resp = await fetch(`/api/state?token=${encodeURIComponent(WEB_TOKEN)}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as SessionPayload;
      hydrateSession(data);
    } catch (err) {
      videoSpecsEl.textContent = `加载审片状态失败: ${String(err)}`;
    }
    updateAdaptiveLayout();
    renderNotes();
    window.requestAnimationFrame(() => syncAllSliders());

    // Subscribe to live pushes when AI calls open_video_review
    if (typeof EventSource !== 'undefined') {
      const es = new EventSource(`/api/events?token=${encodeURIComponent(WEB_TOKEN)}`);
      es.addEventListener('session', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as SessionPayload;
          hydrateSession(payload);
          showToast(`AI 已推送新视频：${payload.video?.title || payload.video?.name || ''}`);
        } catch {
          // ignore malformed event
        }
      });
    }
    window.setTimeout(() => void checkAppUpdate(false), 1800);
    return;
  }

  try {
    await app.connect();
    state.hasConnected = true;
    const hostCtx = app.getHostContext() as Record<string, unknown> | undefined;
    // Always lock neutral darkroom theme so video tones stay accurate
    applyDocumentTheme('dark');
    const styles = hostCtx?.styles as { css?: { fonts?: string } } | undefined;
    if (styles?.css?.fonts) applyHostFonts(styles.css.fonts);

    const saved = hostCtx?.viewState as { version?: number; videoPath?: string; compareVideoPath?: string } | null | undefined;
    if (saved?.version === 1 && typeof saved.videoPath === 'string' && saved.videoPath) {
      state.savedViewVideoPath = saved.videoPath;
      state.savedViewComparePath = typeof saved.compareVideoPath === 'string' ? saved.compareVideoPath : '';
    }

    const caps = app.getHostCapabilities() as Record<string, unknown> | undefined;
    state.canSendMessage = caps ? Boolean(caps.message) : true;
    state.canUpdateContext = caps ? Boolean(caps.updateModelContext) : true;
    const vsCap = caps?.viewState as { readOnly?: boolean } | boolean | undefined;
    state.canPersistViewState = Boolean(vsCap && (typeof vsCap === 'boolean' || !vsCap.readOnly));
    btnSendChat.style.display = state.canSendMessage ? '' : 'none';
    btnAttachCtx.style.display = state.canUpdateContext ? '' : 'none';
    updateAdaptiveLayout();
    renderNotes();
    window.requestAnimationFrame(() => syncAllSliders());
    window.setTimeout(() => void checkAppUpdate(false), 1800);
  } catch (err) {
    videoSpecsEl.textContent = `连接宿主失败: ${String(err)}`;
  }
})();
