#!/usr/bin/env node
/**
 * DADA Video Review — Antigravity Right-Pane MCP App Server
 *
 * Features:
 * - Renders an interactive frame-accurate video review studio in Antigravity's
 *   right split pane (`aux_pane`), with `hideFloatingComposer: true`.
 * - Streams local videos cleanly via a loopback 127.0.0.1 HTTP Range (206) server
 *   scoped by a per-process random token and strict file allowlist.
 * - Supports Side-by-Side Reference Comparison Mode, D-key bounding-box annotations,
 *   4 review note categories (fix / feel / audio / global), auto-captured annotated
 *   frame PNG snapshots, persistent JSON storage, and 1-click send back to chat.
 */

import crypto from 'node:crypto';
import { execFile, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  registerAppResource,
  registerAppTool,
  RESOURCE_MIME_TYPE,
} from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const PKG_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8'));
    if (typeof pkg?.version === 'string' && pkg.version.trim()) return pkg.version.trim();
  } catch {
    // ignore
  }
  return '1.2.0';
})();
const REPO_WEB_URL = 'https://github.com/ccc414719618-dotcom/dada-video-review';
const RAW_PKG_URL = 'https://raw.githubusercontent.com/ccc414719618-dotcom/dada-video-review/main/package.json';
const LATEST_RELEASE_API_URL = 'https://api.github.com/repos/ccc414719618-dotcom/dada-video-review/releases/latest';
const UPDATE_CHECK_TTL_MS = 6 * 60 * 60 * 1000;
const HTML_PATH = process.env.DADA_REVIEW_APP_HTML || path.join(PLUGIN_ROOT, 'dist', 'app.html');
const APP_URI = 'ui://dada-video-review/app.html';

const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v', '.mkv']);
const SKIP_DIR_RE =
  /^(node_modules|\.git|\.next|dist|build|__pycache__|\.venv|venv|cache|tmp|parts|thumbnails|final_segments|segments|subclips|clips|broll|raw|footage|public|assets|scratch)/i;
const SKIP_FILE_RE =
  /^(seg\d*[_-]|clip\d*[_-]|chunk\d*[_-]|part\d*[_-]|tmp[_-]|patch\d*[_-]|concat[_-])|(_nocap|_silent|_nosound|_video_only|_matte|_alpha|_mask|_raw|_patch|_head|_tail)\./i;

function parseCliFlag(argv, flag, fallback = '') {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === flag && argv[i + 1]) return argv[i + 1];
    if (argv[i].startsWith(`${flag}=`)) return argv[i].slice(flag.length + 1);
  }
  return fallback;
}

function splitDirList(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const parts = [];
  for (const seg of raw.split(path.delimiter)) {
    for (const piece of seg.split(',')) {
      const trimmed = piece.trim();
      if (trimmed) parts.push(trimmed);
    }
  }
  return parts;
}

function resolveScanRoots(argv) {
  const home = os.homedir();
  const rawList = [
    ...splitDirList(parseCliFlag(argv, '--scan-dirs', '')),
    ...splitDirList(process.env.DADA_REVIEW_SCAN_ROOTS || ''),
    process.cwd(),
    path.join(home, 'Desktop'),
    path.join(home, 'Downloads'),
    path.join(home, 'Movies'),
    path.join(home, 'Videos'),
  ];
  const seen = new Set();
  const roots = [];
  for (const dir of rawList) {
    const abs = path.resolve(dir);
    if (seen.has(abs)) continue;
    seen.add(abs);
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) {
        roots.push(abs);
      }
    } catch {
      // ignore inaccessible directories
    }
  }
  return roots;
}

function openUrlInBrowser(url) {
  try {
    if (process.platform === 'darwin') {
      execFile('open', [url], () => {});
    } else if (process.platform === 'linux') {
      execFile('xdg-open', [url], () => {});
    } else if (process.platform === 'win32') {
      execFile('cmd', ['/c', 'start', '', url], () => {});
    }
  } catch {
    // non-fatal
  }
}

function copyTextToClipboard(text) {
  if (!text) return false;
  const candidates =
    process.platform === 'darwin'
      ? [['pbcopy', []]]
      : process.platform === 'win32'
        ? [['clip', []]]
        : [
            ['wl-copy', []],
            ['xclip', ['-selection', 'clipboard']],
          ];
  for (const [cmd, args] of candidates) {
    try {
      const res = spawnSync(cmd, args, { input: text, encoding: 'utf8', timeout: 5000 });
      if (res.status === 0) return true;
    } catch {
      // try next clipboard utility
    }
  }
  return false;
}

const CLI_ARGS = process.argv.slice(2);
const DEFAULT_SCAN_ROOTS = resolveScanRoots(CLI_ARGS);
const DATA_DIR = path.resolve(parseCliFlag(CLI_ARGS, '--data-dir', path.join(PLUGIN_ROOT, 'data')));
const CLIENT_MODE = parseCliFlag(CLI_ARGS, '--client', 'antigravity').toLowerCase();
const STANDALONE_IDX = CLI_ARGS.indexOf('--standalone');
const STANDALONE_MODE = STANDALONE_IDX >= 0 || CLI_ARGS.some((a) => a.startsWith('--standalone='));
const STANDALONE_VIDEO = (() => {
  const eq = CLI_ARGS.find((a) => a.startsWith('--standalone='));
  if (eq) return eq.slice('--standalone='.length);
  if (STANDALONE_IDX >= 0 && CLI_ARGS[STANDALONE_IDX + 1] && !CLI_ARGS[STANDALONE_IDX + 1].startsWith('--')) {
    return CLI_ARGS[STANDALONE_IDX + 1];
  }
  return '';
})();

const REVIEWS_DIR = path.join(DATA_DIR, 'reviews');
const SNAPSHOTS_DIR = path.join(DATA_DIR, 'snapshots');
const CONVS_DIR = path.join(DATA_DIR, 'conversations');
const INBOX_DIR = path.join(DATA_DIR, 'inbox');
const LAST_SESSION_PATH = path.join(DATA_DIR, 'last-session.json');
const UPDATE_CACHE_PATH = path.join(DATA_DIR, 'update-check.json');

fs.mkdirSync(REVIEWS_DIR, { recursive: true });
fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
fs.mkdirSync(CONVS_DIR, { recursive: true });
fs.mkdirSync(INBOX_DIR, { recursive: true });
try {
  fs.writeFileSync(path.join(PLUGIN_ROOT, '.data-dir'), DATA_DIR + '\n', 'utf8');
} catch {
  // best-effort pointer for external tools
}

// ---------- Local Authenticated Range-Streaming Media & Web Studio Server ----------

const AUTH_TOKEN = crypto.randomBytes(24).toString('hex');
const authorizedFiles = new Map(); // fileId -> absPath
const sseClients = new Set(); // active EventSource responses for Web Studio Mode
let lastOpenedRef = null; // in-memory { videoPath, title, episodeId, compareVideoPath, compareTitle }
let activeMediaOrigin = '';

function buildReviewUrl(mediaOrigin = activeMediaOrigin) {
  return `${mediaOrigin}/?mode=web&token=${AUTH_TOKEN}&client=${encodeURIComponent(CLIENT_MODE)}`;
}

function broadcastWebSession(payload) {
  if (!sseClients.size) return;
  const frame = `event: session\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const clientRes of sseClients) {
    try {
      clientRes.write(frame);
    } catch {
      sseClients.delete(clientRes);
    }
  }
}

function sendJson(res, statusCode, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Request body too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err?.message || err}`));
      }
    });
    req.on('error', reject);
  });
}

function makeId(str) {
  return crypto.createHash('sha256').update(str).digest('hex').slice(0, 16);
}

function registerFile(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    throw new Error(`文件不存在: ${abs}`);
  }
  const stat = fs.statSync(abs);
  if (!stat.isFile()) {
    throw new Error(`路径不是文件: ${abs}`);
  }
  const ext = path.extname(abs).toLowerCase();
  if (!VIDEO_EXTS.has(ext)) {
    throw new Error(`暂不支持的视频格式 (${ext})，请使用 mp4 / mov / webm / m4v`);
  }
  const id = makeId(abs);
  authorizedFiles.set(id, abs);
  return id;
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mkv') return 'video/x-matroska';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

function createMediaServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');

      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      try {
        const url = new URL(req.url || '/', 'http://127.0.0.1');
        if (url.searchParams.get('token') !== AUTH_TOKEN) {
          res.writeHead(403, { 'Content-Type': 'text/plain' });
          res.end('Forbidden');
          return;
        }

        if (url.pathname === '/snapshot') {
          const base = path.basename(url.searchParams.get('file') || '');
          const snapPath = path.join(SNAPSHOTS_DIR, base);
          if (!base || !fs.existsSync(snapPath)) {
            res.writeHead(404);
            res.end('Not Found');
            return;
          }
          const stat = fs.statSync(snapPath);
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Content-Length': stat.size,
            'Cache-Control': 'no-store',
          });
          fs.createReadStream(snapPath).pipe(res);
          return;
        }

        if ((url.pathname === '/' || url.pathname === '/review') && req.method === 'GET') {
          const html = fs.readFileSync(HTML_PATH, 'utf8');
          const buf = Buffer.from(html, 'utf8');
          res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Length': buf.byteLength,
            'Cache-Control': 'no-store',
          });
          res.end(buf);
          return;
        }

        if (url.pathname === '/api/events' && req.method === 'GET') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          });
          res.write(': connected\n\n');
          sseClients.add(res);
          const heartbeat = setInterval(() => {
            try {
              res.write(': ping\n\n');
            } catch {
              clearInterval(heartbeat);
              sseClients.delete(res);
            }
          }, 25000);
          req.on('close', () => {
            clearInterval(heartbeat);
            sseClients.delete(res);
          });
          return;
        }

        if (url.pathname === '/api/state' && req.method === 'GET') {
          buildVideoPayload(activeMediaOrigin, lastOpenedRef || {})
            .then((payload) => sendJson(res, 200, payload))
            .catch((err) => sendJson(res, 500, { isError: true, message: String(err?.message || err) }));
          return;
        }

        if (url.pathname.startsWith('/api/') && req.method === 'POST') {
          readJsonBody(req)
            .then(async (body) => {
              if (url.pathname === '/api/load') {
                const nextArgs = { ...body };
                if (body.clearCompare) nextArgs.compareVideoPath = '';
                const payload = await buildVideoPayload(activeMediaOrigin, nextArgs);
                if (!payload.empty && payload.video?.path) {
                  lastOpenedRef = {
                    videoPath: payload.video.path,
                    title: payload.video.title || '',
                    episodeId: payload.episodeId || '',
                    compareVideoPath: payload.compareVideo?.path || '',
                    compareTitle: payload.compareVideo?.title || '',
                  };
                }
                sendJson(res, 200, {
                  isError: false,
                  content: [{ type: 'text', text: payload.empty ? 'empty' : `loaded ${payload.video.name}` }],
                  structuredContent: payload,
                });
                return;
              }
              if (url.pathname === '/api/refresh') {
                const result = await handleRefreshLatest(body, {});
                const sc = result?.structuredContent;
                if (sc?.payload && !sc.payload.empty && sc.payload.video?.path) {
                  lastOpenedRef = {
                    videoPath: sc.payload.video.path,
                    title: sc.payload.video.title || '',
                    episodeId: sc.payload.episodeId || '',
                    compareVideoPath: sc.payload.compareVideo?.path || '',
                    compareTitle: sc.payload.compareVideo?.title || '',
                  };
                }
                sendJson(res, result?.isError ? 400 : 200, result);
                return;
              }
              if (url.pathname === '/api/notes') {
                sendJson(res, 200, handleSaveNotes(body));
                return;
              }
              if (url.pathname === '/api/snapshot') {
                const result = handleSaveSnapshot(body);
                sendJson(res, result?.isError ? 400 : 200, result);
                return;
              }
              if (url.pathname === '/api/pick-file') {
                const result = await handlePickLocalFile(body);
                sendJson(res, 200, result);
                return;
              }
              if (url.pathname === '/api/recent') {
                const recentVideos = scanRecentVideos(Number(body?.limit) || 28);
                sendJson(res, 200, {
                  content: [{ type: 'text', text: `Found ${recentVideos.length} videos` }],
                  structuredContent: { recentVideos },
                });
                return;
              }
              if (url.pathname === '/api/archive') {
                sendJson(res, 200, handleArchiveSession(body));
                return;
              }
              if (url.pathname === '/api/submit-review') {
                sendJson(res, 200, handleSubmitReview(body));
                return;
              }
              if (url.pathname === '/api/check-update') {
                const result = await handleCheckUpdate(body);
                sendJson(res, 200, result);
                return;
              }
              sendJson(res, 404, { isError: true, message: `Unknown API route: ${url.pathname}` });
            })
            .catch((err) => sendJson(res, 400, { isError: true, message: String(err?.message || err) }));
          return;
        }

        if (url.pathname === '/media') {
          const id = url.searchParams.get('id') || '';
          const absPath = authorizedFiles.get(id);
          if (!absPath || !fs.existsSync(absPath)) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            res.end('Video not found or unauthorized');
            return;
          }

          const stat = fs.statSync(absPath);
          const total = stat.size;
          const mime = getMimeType(absPath);
          const rangeHeader = req.headers.range;

          if (rangeHeader) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
            if (!match) {
              res.writeHead(416, { 'Content-Range': `bytes */${total}` });
              res.end();
              return;
            }
            const start = match[1] ? Number.parseInt(match[1], 10) : 0;
            const end = match[2] ? Math.min(Number.parseInt(match[2], 10), total - 1) : total - 1;
            if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
              res.writeHead(416, { 'Content-Range': `bytes */${total}` });
              res.end();
              return;
            }
            const chunkSize = end - start + 1;
            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${total}`,
              'Accept-Ranges': 'bytes',
              'Content-Length': chunkSize,
              'Content-Type': mime,
              'Cache-Control': 'no-store',
            });
            if (req.method === 'HEAD') {
              res.end();
              return;
            }
            const stream = fs.createReadStream(absPath, { start, end });
            res.on('close', () => stream.destroy());
            stream.on('error', () => {
              if (!res.headersSent) res.writeHead(500);
              res.end();
            });
            stream.pipe(res);
            return;
          }

          res.writeHead(200, {
            'Accept-Ranges': 'bytes',
            'Content-Length': total,
            'Content-Type': mime,
            'Cache-Control': 'no-store',
          });
          if (req.method === 'HEAD') {
            res.end();
            return;
          }
          const stream = fs.createReadStream(absPath);
          res.on('close', () => stream.destroy());
          stream.on('error', () => {
            if (!res.headersSent) res.writeHead(500);
            res.end();
          });
          stream.pipe(res);
          return;
        }

        res.writeHead(404);
        res.end('Not Found');
      } catch (err) {
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end(String(err?.message || err));
      }
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      activeMediaOrigin = `http://127.0.0.1:${addr.port}`;
      resolve({ server, port: addr.port, origin: activeMediaOrigin });
    });
  });
}

// ---------- FFprobe Metadata & Recent Video Scanner ----------

function parseFraction(str) {
  if (!str) return 0;
  const parts = String(str).split('/');
  if (parts.length === 2) {
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (a > 0 && b > 0) return Number((a / b).toFixed(3));
  }
  const n = Number(str);
  return Number.isFinite(n) && n > 0 ? Number(n.toFixed(3)) : 0;
}

async function probeVideo(absPath, fallbackFps = 0) {
  const stat = fs.statSync(absPath);
  const env = {
    ...process.env,
    PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}`,
  };
  let meta = {
    durationSec: 0,
    width: 1920,
    height: 1080,
    fps: fallbackFps || 60,
    codec: '',
    audioCodec: '',
    sampleRate: 0,
    fileSizeMB: Number((stat.size / (1024 * 1024)).toFixed(2)),
    mtimeMs: stat.mtimeMs,
  };
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', absPath],
      { env, timeout: 8000 }
    );
    const parsed = JSON.parse(stdout || '{}');
    const vStream = (parsed.streams || []).find((s) => s.codec_type === 'video');
    const aStream = (parsed.streams || []).find((s) => s.codec_type === 'audio');
    if (vStream) {
      let rawW = Number(vStream.width) || meta.width;
      let rawH = Number(vStream.height) || meta.height;
      // Respect phone/MOV rotation metadata (±90° / ±270°) so portrait videos report true display dimensions
      let rot = Number(vStream.tags?.rotate || 0);
      if (!rot && Array.isArray(vStream.side_data_list)) {
        const sd = vStream.side_data_list.find((x) => x && typeof x.rotation !== 'undefined');
        if (sd) rot = Number(sd.rotation || 0);
      }
      if (Math.abs(rot) % 180 === 90) {
        [rawW, rawH] = [rawH, rawW];
      }
      meta.width = rawW;
      meta.height = rawH;
      meta.codec = vStream.codec_name || '';
      const probedFps =
        parseFraction(vStream.avg_frame_rate) || parseFraction(vStream.r_frame_rate);
      if (probedFps > 0) meta.fps = fallbackFps || probedFps;
    }
    if (aStream) {
      meta.audioCodec = aStream.codec_name || '';
      meta.sampleRate = Number(aStream.sample_rate) || 0;
    }
    const dur = Number(parsed.format?.duration || vStream?.duration || 0);
    if (Number.isFinite(dur) && dur > 0) meta.durationSec = Number(dur.toFixed(3));
  } catch {
    // ffprobe optional fallback; HTML5 video will still report exact duration/dimensions
  }
  return meta;
}

function scanRecentVideos(limit = 24) {
  const found = [];
  const seen = new Set();

  function walk(dir, depth) {
    if (depth > 4) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIR_RE.test(ent.name)) continue;
        walk(full, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (!VIDEO_EXTS.has(ext)) continue;
        if (SKIP_FILE_RE.test(ent.name)) continue;
        if (seen.has(full)) continue;
        seen.add(full);
        try {
          const st = fs.statSync(full);
          if (st.size < 300 * 1024) continue;
          found.push({
            path: full,
            name: ent.name,
            folder: path.basename(path.dirname(full)),
            sizeMB: Number((st.size / (1024 * 1024)).toFixed(1)),
            mtimeMs: st.mtimeMs,
          });
        } catch {
          // ignore unreadable
        }
      }
    }
  }

  for (const root of DEFAULT_SCAN_ROOTS) {
    if (fs.existsSync(root)) walk(root, 0);
  }
  found.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return found.slice(0, limit);
}

// ---------- Per-Conversation Context & Transcript Video Resolver ----------

const BRAIN_ROOT = path.join(os.homedir(), '.gemini', 'antigravity', 'brain');

function extractConvMeta(extra = {}, fallbackArgs = {}) {
  const meta = extra?._meta || {};
  const convId =
    meta['antigravity.google/root_conversation_id'] ||
    meta['antigravity.google/conversation_id'] ||
    fallbackArgs?.conversationId ||
    '';
  const artifactsDir =
    meta['antigravity.google/artifacts_dir'] ||
    fallbackArgs?.artifactsDir ||
    (convId ? path.join(BRAIN_ROOT, convId) : '');
  return { convId: String(convId || '').trim(), artifactsDir: String(artifactsDir || '').trim() };
}

function convStatePath(convId) {
  const safe = String(convId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return safe ? path.join(CONVS_DIR, `${safe}.json`) : '';
}

function getTranscriptStats(convId, artifactsDir) {
  const baseDir = artifactsDir || (convId ? path.join(BRAIN_ROOT, convId) : '');
  if (!baseDir) return { path: '', size: 0 };
  const tp = path.join(baseDir, '.system_generated', 'logs', 'transcript.jsonl');
  try {
    const st = fs.statSync(tp);
    return { path: tp, size: st.size };
  } catch {
    return { path: tp, size: 0 };
  }
}

function loadConvBinding(convId) {
  const fp = convStatePath(convId);
  if (!fp || !fs.existsSync(fp)) return null;
  try {
    const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
    if (d?.videoPath && fs.existsSync(d.videoPath)) return d;
  } catch {
    // ignore
  }
  return null;
}

function saveConvBinding(convId, artifactsDir, doc) {
  const fp = convStatePath(convId);
  if (!fp || !doc?.videoPath) return;
  const { size: transcriptSize } = getTranscriptStats(convId, artifactsDir);
  const record = {
    conversationId: convId,
    videoPath: path.resolve(doc.videoPath),
    title: doc.title || path.basename(doc.videoPath),
    episodeId: doc.episodeId || '',
    compareVideoPath: doc.compareVideoPath || '',
    compareTitle: doc.compareTitle || '',
    transcriptSizeAtBind: transcriptSize,
    boundAtMs: Date.now(),
    updatedAt: new Date().toISOString(),
  };
  try {
    const tmp = `${fp}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(record, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, fp);
  } catch {
    // non-fatal
  }
}

function findLatestVideoInConversationTranscript(convId, artifactsDir) {
  const { path: tp, size } = getTranscriptStats(convId, artifactsDir);
  if (!tp || size <= 0) return null;
  let tail = '';
  try {
    const readSize = Math.min(size, 524288);
    const fd = fs.openSync(tp, 'r');
    const buf = Buffer.alloc(readSize);
    fs.readSync(fd, buf, 0, readSize, size - readSize);
    fs.closeSync(fd);
    tail = buf.toString('utf8');
  } catch {
    return null;
  }

  tail = tail.replace(/%[0-9A-Fa-f]{2}(?:%[0-9A-Fa-f]{2})+/g, (m) => {
    try {
      return decodeURIComponent(m);
    } catch {
      return m;
    }
  });

  const re = /\/(?:Volumes|Users|home|mnt)\/[^\s"'`<>()|\[\]{}\\]+?\.(?:mp4|mov|webm|m4v)/gi;
  const lastPosMap = new Map();
  let m;
  while ((m = re.exec(tail)) !== null) {
    const cleaned = m[0].replace(/[),.;:!?]+$/, '');
    lastPosMap.set(path.resolve(cleaned), m.index);
  }
  if (!lastPosMap.size) return null;

  const now = Date.now();
  const candidates = [];
  for (const [abs, pos] of lastPosMap.entries()) {
    try {
      const fst = fs.statSync(abs);
      if (!fst.isFile() || fst.size < 100 * 1024) continue;
      const base = path.basename(abs);
      const isHardJunk =
        /^(seg\d*[_-]|clip\d*[_-]|chunk\d*[_-]|part\d*[_-]|tmp[_-]|patch\d*[_-]|concat[_-])|(_nocap|_silent|_nosound|_matte|_alpha|_mask|_raw|_patch|_head|_tail)\./i.test(base) ||
        /\/(final_segments|subclips|clips_)/i.test(abs);
      const isScratch = /\/scratch\//i.test(abs) || /_video_only\./i.test(base);
      const isRecent24h = now - fst.mtimeMs <= 24 * 3600 * 1000;
      candidates.push({ abs, pos, mtimeMs: fst.mtimeMs, isHardJunk, isScratch, isRecent24h });
    } catch {
      // file missing
    }
  }
  if (!candidates.length) return null;

  let pool = candidates.filter((c) => !c.isHardJunk);
  if (!pool.length) pool = candidates;

  const nonScratch = pool.filter((c) => !c.isScratch);
  if (nonScratch.length) pool = nonScratch;

  const recentPool = pool.filter((c) => c.isRecent24h);
  if (recentPool.length) pool = recentPool;

  pool.sort((a, b) => b.pos - a.pos);
  return { path: pool[0].abs, mtimeMs: pool[0].mtimeMs, transcriptSize: size };
}

function resolveBestVideoForConversation(convId, artifactsDir) {
  if (!convId) return null;
  const bound = loadConvBinding(convId);
  const fromTranscript = findLatestVideoInConversationTranscript(convId, artifactsDir);
  if (bound && fromTranscript) {
    try {
      const boundMtime = fs.statSync(bound.videoPath).mtimeMs;
      if (
        fromTranscript.path !== bound.videoPath &&
        fromTranscript.transcriptSize > (bound.transcriptSizeAtBind || 0) + 150 &&
        fromTranscript.mtimeMs >= boundMtime - 5000
      ) {
        return { videoPath: fromTranscript.path, title: '', episodeId: '' };
      }
    } catch {
      return { videoPath: fromTranscript.path, title: '', episodeId: '' };
    }
    return bound;
  }
  if (fromTranscript) {
    return { videoPath: fromTranscript.path, title: '', episodeId: '' };
  }
  return bound;
}

// ---------- Persistent Review Sessions ----------

function sessionFilePath(sessionId) {
  const safe = String(sessionId).replace(/[^a-zA-Z0-9_-]/g, '');
  return path.join(REVIEWS_DIR, `${safe}.json`);
}

function loadSession(sessionId) {
  const fp = sessionFilePath(sessionId);
  if (!fs.existsSync(fp)) return null;
  try {
    return JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch {
    return null;
  }
}

function saveSession(doc, { updateLastRef = false } = {}) {
  const fp = sessionFilePath(doc.sessionId);
  const tmp = `${fp}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, fp);
  if (updateLastRef) {
    fs.writeFileSync(
      LAST_SESSION_PATH,
      JSON.stringify(
        {
          sessionId: doc.sessionId,
          videoPath: doc.videoPath,
          title: doc.title,
          compareVideoPath: doc.compareVideoPath || '',
          compareTitle: doc.compareTitle || '',
          episodeId: doc.episodeId || '',
          openedAt: doc.openedAt || doc.updatedAt,
          updatedAt: doc.updatedAt,
        },
        null,
        2
      ) + '\n',
      'utf8'
    );
  }
}

function listActiveSessions(recentVideos = []) {
  const files = fs
    .readdirSync(REVIEWS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => path.join(REVIEWS_DIR, f));
  const sessions = [];
  const knownPaths = new Set();

  for (const fp of files) {
    try {
      const doc = JSON.parse(fs.readFileSync(fp, 'utf8'));
      if (!doc?.videoPath || !fs.existsSync(doc.videoPath)) continue;
      knownPaths.add(path.resolve(doc.videoPath));
      if (doc.archived) continue;
      const st = fs.statSync(doc.videoPath);
      sessions.push({
        sessionId: doc.sessionId,
        videoPath: doc.videoPath,
        title: doc.title || path.basename(doc.videoPath),
        episodeId: doc.episodeId || '',
        notesCount: Array.isArray(doc.notes) ? doc.notes.length : 0,
        openedAt: doc.openedAt || doc.updatedAt || '',
        updatedAt: doc.updatedAt || '',
        mtimeMs: st.mtimeMs,
        isFreshRender: false,
      });
    } catch {
      // ignore unreadable session file
    }
  }

  sessions.sort((a, b) =>
    String(b.openedAt || b.updatedAt || '').localeCompare(String(a.openedAt || a.updatedAt || ''))
  );

  // Also surface up to 3 freshly rendered videos (within last 12h) not yet in any active review session
  const freshCutoffMs = Date.now() - 12 * 3600 * 1000;
  const freshItems = [];
  for (const rv of recentVideos) {
    if (rv.mtimeMs < freshCutoffMs) continue;
    const abs = path.resolve(rv.path);
    if (knownPaths.has(abs)) continue;
    freshItems.push({
      sessionId: makeId(abs),
      videoPath: abs,
      title: rv.name.replace(/\.[^.]+$/, ''),
      episodeId: rv.folder,
      notesCount: 0,
      openedAt: new Date(rv.mtimeMs).toISOString(),
      updatedAt: new Date(rv.mtimeMs).toISOString(),
      mtimeMs: rv.mtimeMs,
      isFreshRender: true,
    });
    if (freshItems.length >= 3) break;
  }

  return [...sessions, ...freshItems].slice(0, 8);
}

function loadLastSessionRef() {
  if (!fs.existsSync(LAST_SESSION_PATH)) return null;
  try {
    const ref = JSON.parse(fs.readFileSync(LAST_SESSION_PATH, 'utf8'));
    if (ref?.videoPath && fs.existsSync(ref.videoPath)) return ref;
  } catch {
    // ignore
  }
  return null;
}

async function buildVideoPayload(mediaOrigin, opts = {}, convCtx = {}) {
  const { convId = '', artifactsDir = '' } = convCtx;
  const explicitOpen = Boolean(opts.videoPath);
  let mainPath = opts.videoPath ? path.resolve(opts.videoPath) : '';
  let comparePath = opts.compareVideoPath ? path.resolve(opts.compareVideoPath) : '';
  let title = opts.title || '';
  let compareTitle = opts.compareTitle || '';
  let episodeId = opts.episodeId || '';

  const recentVideos = scanRecentVideos(24);
  const activeSessions = listActiveSessions(recentVideos);

  if (!mainPath && convId) {
    // Priority 0: Resolve directly from THIS owning conversation's binding or transcript.jsonl!
    const convResolved = resolveBestVideoForConversation(convId, artifactsDir);
    if (convResolved?.videoPath && fs.existsSync(convResolved.videoPath)) {
      mainPath = convResolved.videoPath;
      title = title || convResolved.title || '';
      episodeId = episodeId || convResolved.episodeId || '';
    }
  }

  if (!mainPath) {
    // Global fallback only when conversation has no video of its own
    const last = loadLastSessionRef();
    const lastOpenedMs = last ? Date.parse(last.openedAt || last.updatedAt || '') || 0 : 0;
    const newestFresh = activeSessions.find((s) => s.isFreshRender && s.mtimeMs > lastOpenedMs);

    if (newestFresh) {
      mainPath = newestFresh.videoPath;
      title = newestFresh.title;
      episodeId = newestFresh.episodeId;
    } else if (last) {
      mainPath = last.videoPath;
      title = title || last.title || '';
      episodeId = episodeId || last.episodeId || '';
    } else if (recentVideos.length > 0) {
      mainPath = recentVideos[0].path;
    }
  }

  if (!mainPath || !fs.existsSync(mainPath)) {
    return {
      empty: true,
      explicitOpen,
      conversationId: convId,
      artifactsDir,
      mediaOrigin,
      token: AUTH_TOKEN,
      activeSessions,
      recentVideos,
      reviewsDir: REVIEWS_DIR,
      snapshotsDir: SNAPSHOTS_DIR,
    };
  }

  const mainId = registerFile(mainPath);
  const mainMeta = await probeVideo(mainPath, opts.fps || 0);
  const sessionId = mainId;
  const existing = loadSession(sessionId);

  let compareVideo = null;
  if (comparePath && fs.existsSync(comparePath)) {
    const cmpId = registerFile(comparePath);
    const cmpMeta = await probeVideo(comparePath, 0);
    compareVideo = {
      id: cmpId,
      path: comparePath,
      name: path.basename(comparePath),
      title: compareTitle || `参考: ${path.basename(comparePath)}`,
      url: `${mediaOrigin}/media?id=${cmpId}&token=${AUTH_TOKEN}&v=${Math.round(cmpMeta.mtimeMs)}`,
      ...cmpMeta,
    };
  }

  const resolvedTitle = title || existing?.title || path.basename(mainPath);
  const resolvedEpisodeId = episodeId || existing?.episodeId || path.basename(path.dirname(mainPath));
  const rawNotes = Array.isArray(existing?.notes) ? existing.notes : [];
  const notes = rawNotes.map((n) => {
    if (n?.snapshotPath && fs.existsSync(n.snapshotPath)) {
      const fileName = path.basename(n.snapshotPath);
      return {
        ...n,
        snapshotUrl: `${mediaOrigin}/snapshot?file=${encodeURIComponent(fileName)}&token=${AUTH_TOKEN}`,
      };
    }
    return n;
  });

  const nowIso = new Date().toISOString();
  const sessionDoc = {
    sessionId,
    videoPath: mainPath,
    title: resolvedTitle,
    episodeId: resolvedEpisodeId,
    compareVideoPath: compareVideo?.path || '',
    compareTitle: compareVideo?.title || '',
    fps: mainMeta.fps,
    width: mainMeta.width,
    height: mainMeta.height,
    durationSec: mainMeta.durationSec,
    archived: false,
    openedAt: explicitOpen ? nowIso : existing?.openedAt || nowIso,
    updatedAt: nowIso,
    notes,
  };
  // Bind this video strictly to THIS conversation when convId is known
  if (convId) {
    saveConvBinding(convId, artifactsDir, sessionDoc);
  }
  saveSession(sessionDoc, { updateLastRef: explicitOpen || !loadLastSessionRef() });

  const refreshedSessions = listActiveSessions(recentVideos);

  return {
    empty: false,
    explicitOpen,
    conversationId: convId,
    artifactsDir,
    mediaOrigin,
    token: AUTH_TOKEN,
    sessionId,
    episodeId: resolvedEpisodeId,
    openedAt: sessionDoc.openedAt,
    reviewsDir: REVIEWS_DIR,
    snapshotsDir: SNAPSHOTS_DIR,
    video: {
      id: mainId,
      path: mainPath,
      name: path.basename(mainPath),
      title: resolvedTitle,
      url: `${mediaOrigin}/media?id=${mainId}&token=${AUTH_TOKEN}&v=${Math.round(mainMeta.mtimeMs)}`,
      ...mainMeta,
    },
    compareVideo,
    notes,
    activeSessions: refreshedSessions,
    recentVideos,
  };
}

// ---------- Shared Core Handlers (used by both MCP tools & Web Studio REST routes) ----------

function handleSaveNotes(args = {}) {
  const existing = loadSession(args.sessionId) || {};
  const doc = {
    ...existing,
    sessionId: args.sessionId,
    videoPath: args.videoPath,
    title: args.title || existing.title || path.basename(args.videoPath),
    episodeId: args.episodeId || existing.episodeId || '',
    compareVideoPath: args.compareVideoPath ?? existing.compareVideoPath ?? '',
    compareTitle: args.compareTitle ?? existing.compareTitle ?? '',
    fps: args.fps || existing.fps || 60,
    width: args.width || existing.width || 1920,
    height: args.height || existing.height || 1080,
    durationSec: args.durationSec || existing.durationSec || 0,
    archived: false,
    updatedAt: new Date().toISOString(),
    notes: args.notes || [],
  };
  // Do NOT overwrite global last-session when saving notes in parallel conversations
  saveSession(doc, { updateLastRef: false });
  return {
    content: [{ type: 'text', text: `Saved ${doc.notes.length} notes` }],
    structuredContent: { ok: true, count: doc.notes.length, updatedAt: doc.updatedAt },
  };
}

function handleSaveSnapshot({ sessionId, noteId, dataUrl } = {}) {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!match) {
    return { isError: true, content: [{ type: 'text', text: 'Invalid PNG dataUrl' }] };
  }
  const safeSession = String(sessionId).replace(/[^a-zA-Z0-9_-]/g, '');
  const safeNote = String(noteId).replace(/[^a-zA-Z0-9_-]/g, '');
  const fileName = `${safeSession}_${safeNote}.png`;
  const filePath = path.join(SNAPSHOTS_DIR, fileName);
  fs.writeFileSync(filePath, Buffer.from(match[1], 'base64'));
  const previewUrl = `${activeMediaOrigin}/snapshot?file=${encodeURIComponent(fileName)}&token=${AUTH_TOKEN}`;
  return {
    content: [{ type: 'text', text: filePath }],
    structuredContent: { ok: true, filePath, fileName, previewUrl },
  };
}

async function handlePickLocalFile({ prompt = '选择要审看的视频文件' } = {}) {
  if (process.platform !== 'darwin') {
    return { content: [{ type: 'text', text: 'unsupported' }], structuredContent: { cancelled: true } };
  }
  try {
    const safePrompt = String(prompt).replace(/"/g, '');
    const script = `POSIX path of (choose file with prompt "${safePrompt}" of type {"public.movie", "public.mpeg-4", "com.apple.quicktime-movie"})`;
    const { stdout } = await execFileAsync('osascript', ['-e', script], { timeout: 120000 });
    const picked = stdout.trim();
    return {
      content: [{ type: 'text', text: picked }],
      structuredContent: { cancelled: !picked, path: picked },
    };
  } catch {
    return {
      content: [{ type: 'text', text: 'cancelled' }],
      structuredContent: { cancelled: true, path: '' },
    };
  }
}

function handleArchiveSession({ sessionId } = {}) {
  const existing = loadSession(sessionId);
  if (existing) {
    existing.archived = true;
    existing.updatedAt = new Date().toISOString();
    saveSession(existing, { updateLastRef: false });
  }
  const recentVideos = scanRecentVideos(24);
  const activeSessions = listActiveSessions(recentVideos);
  return {
    content: [{ type: 'text', text: `archived ${sessionId}` }],
    structuredContent: { ok: true, activeSessions },
  };
}

function handleSubmitReview({
  sessionId = '',
  videoPath = '',
  title = '',
  episodeId = '',
  promptText = '',
  notes = [],
} = {}) {
  const safeSession = String(sessionId || makeId(videoPath || String(Date.now()))).replace(/[^a-zA-Z0-9_-]/g, '');
  const snapshotPaths = (Array.isArray(notes) ? notes : [])
    .map((n) => n?.snapshotPath)
    .filter((p) => typeof p === 'string' && p.length > 0 && fs.existsSync(p));

  const packet = {
    submittedAt: new Date().toISOString(),
    client: CLIENT_MODE,
    sessionId: safeSession,
    videoPath: videoPath || '',
    title: title || (videoPath ? path.basename(videoPath) : ''),
    episodeId: episodeId || '',
    notesCount: Array.isArray(notes) ? notes.length : 0,
    promptText: String(promptText || ''),
    snapshotPaths,
    notes: Array.isArray(notes) ? notes : [],
  };

  fs.mkdirSync(INBOX_DIR, { recursive: true });
  const latestPath = path.join(INBOX_DIR, 'latest.json');
  const sessionInboxPath = path.join(INBOX_DIR, `${safeSession}.json`);
  const serialized = JSON.stringify(packet, null, 2) + '\n';
  for (const target of [latestPath, sessionInboxPath]) {
    const tmp = `${target}.tmp`;
    fs.writeFileSync(tmp, serialized, 'utf8');
    fs.renameSync(tmp, target);
  }

  const copied = copyTextToClipboard(packet.promptText);

  return {
    content: [{ type: 'text', text: `Submitted ${packet.notesCount} notes to ${latestPath}` }],
    structuredContent: {
      ok: true,
      copied,
      inboxPath: latestPath,
      sessionInboxPath,
      snapshotCount: snapshotPaths.length,
      submittedAt: packet.submittedAt,
    },
  };
}

// ---------- Boot Media Server ----------

const { origin: MEDIA_ORIGIN } = await createMediaServer();

const mcp = new McpServer(
  { name: 'dada-video-review', version: PKG_VERSION },
  { capabilities: { tools: {}, resources: {} } }
);

const RESOURCE_META = {
  ui: {
    prefersBorder: false,
    csp: {
      resourceDomains: [MEDIA_ORIGIN],
      connectDomains: [MEDIA_ORIGIN],
    },
  },
};

registerAppResource(
  mcp,
  'DADA Video Review Studio',
  APP_URI,
  {
    description: 'Right-pane frame-accurate video review, D-key box annotation, and side-by-side compare UI.',
    mimeType: RESOURCE_MIME_TYPE,
    _meta: RESOURCE_META,
  },
  async () => {
    const html = fs.readFileSync(HTML_PATH, 'utf8');
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: html,
          _meta: RESOURCE_META,
        },
      ],
    };
  }
);

const PANE_META = {
  ui: { resourceUri: APP_URI },
  'com.google.antigravity/ui': {
    entrypoints: [
      {
        type: 'aux_pane',
        title: 'Video Review',
        hideFloatingComposer: true,
      },
    ],
  },
};

// 1. Primary Tool (Model + App + Right Split Pane Entrypoint / Web Studio)
registerAppTool(
  mcp,
  'open_video_review',
  {
    title: 'Open Video Review',
    description:
      'Open a local video (and optional reference comparison video) for frame-accurate playback, D-key red-box annotation, sound-only pass auditing, and AI revision handoff. Opens Antigravity right split pane in Antigravity, or live local Web Studio browser tab (SSE-synced) in Codex / WorkBuddy / Claude Code.',
    inputSchema: {
      videoPath: z.string().optional().describe('Absolute local path to the primary video (.mp4/.mov/.webm). Omit to resume last session or pick recent video.'),
      compareVideoPath: z.string().optional().describe('Optional reference video path for Side-by-Side comparison mode.'),
      title: z.string().optional().describe('Short display title for the primary video (e.g. "Ch03 v2 审片版").'),
      compareTitle: z.string().optional().describe('Short display title for the reference video.'),
      episodeId: z.string().optional().describe('Episode identifier to group v1..vFinal review logs for tasteLedger distillation.'),
      fps: z.number().optional().describe('Override FPS if ffprobe cannot detect it.'),
      openInBrowser: z.boolean().optional().describe('Optional. Force or suppress auto-opening the local browser studio tab (defaults to true in Codex/WorkBuddy/Claude Code, false in Antigravity).'),
    },
    _meta: PANE_META,
  },
  async (args = {}, extra = {}) => {
    try {
      const convCtx = extractConvMeta(extra, args);
      const payload = await buildVideoPayload(MEDIA_ORIGIN, args || {}, convCtx);
      const isAntigravityCall = CLIENT_MODE === 'antigravity' && Boolean(convCtx.convId);
      const isWebClient = args.openInBrowser === true || (CLIENT_MODE !== 'antigravity' && !isAntigravityCall);
      const reviewUrl = buildReviewUrl(MEDIA_ORIGIN);

      if (!payload.empty && payload.video?.path) {
        lastOpenedRef = {
          videoPath: payload.video.path,
          title: payload.video.title || '',
          episodeId: payload.episodeId || '',
          compareVideoPath: payload.compareVideo?.path || '',
          compareTitle: payload.compareVideo?.title || '',
        };
      }

      if (isWebClient) {
        if (sseClients.size > 0) {
          broadcastWebSession(payload);
        } else if (args.openInBrowser !== false) {
          openUrlInBrowser(reviewUrl);
        }
        payload.reviewUrl = reviewUrl;
      }

      if (payload.empty) {
        return {
          content: [
            {
              type: 'text',
              text: isWebClient
                ? `已打开 DADA Video Review 审片台（${reviewUrl}），当前未指定视频路径，可在页面内选择最近成片或粘贴路径加载。`
                : '已在右侧分屏打开 Video Review 面板，当前未指定视频路径，可在面板内选择最近成片或粘贴路径加载。',
            },
          ],
          structuredContent: payload,
        };
      }
      const v = payload.video;
      const cmpLine = payload.compareVideo
        ? `\n- 对比参考视频：${payload.compareVideo.title} (${payload.compareVideo.path})`
        : '';
      const headerLine = isWebClient
        ? (sseClients.size > 0
            ? `已实时推送新视频到已打开的 DADA Video Review 浏览器窗口：${v.title}`
            : `已在浏览器打开 DADA Video Review：${v.title}`)
        : `已在右侧分屏打开 Video Review：${v.title}`;
      const tailLine = isWebClient
        ? `\n- 审片地址：${reviewUrl}` +
          `\n- 已有审片意见：${payload.notes.length} 条（按 D 框选、Enter 记录；点「提交审片意见」后会自动复制并存盘，回来直接粘贴或调用 get_review_feedback 即可读取全部意见与红框截帧）`
        : `\n- 已有审片意见：${payload.notes.length} 条（按 D 框选画面，完成后点「发送到对话」即可返修）`;
      return {
        content: [
          {
            type: 'text',
            text:
              `${headerLine}\n` +
              `- 路径：${v.path}\n` +
              `- 规格：${v.width}×${v.height} · ${v.fps}fps · ${v.durationSec}s · ${v.fileSizeMB}MB` +
              cmpLine +
              tailLine,
          },
        ],
        structuredContent: payload,
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: `打开审片视频失败: ${err?.message || err}` }],
      };
    }
  }
);

// 1b. Model-visible review feedback reader (for Codex / WorkBuddy / Claude Code / Antigravity)
mcp.registerTool(
  'get_review_feedback',
  {
    title: 'Get Submitted Video Review Feedback',
    description:
      'Read the latest submitted review feedback packet (structured revision prompt + annotated PNG red-box snapshot paths) saved by the Video Review studio when the user clicks "提交审片意见". Falls back to the latest non-empty saved review session if not yet submitted.',
    inputSchema: {
      videoPath: z.string().optional().describe('Optional video path to match a specific session.'),
      episodeId: z.string().optional().describe('Optional episodeId keyword to match a specific session.'),
    },
  },
  async ({ videoPath, episodeId } = {}) => {
    const absFilter = videoPath ? path.resolve(videoPath) : '';
    const epLower = (episodeId || '').toLowerCase();
    const matchesPacket = (p) => {
      if (!p) return false;
      if (absFilter && p.videoPath && path.resolve(p.videoPath) !== absFilter) return false;
      if (epLower) {
        const hay = `${p.episodeId || ''} ${p.title || ''} ${p.videoPath || ''}`.toLowerCase();
        if (!hay.includes(epLower)) return false;
      }
      return true;
    };

    let chosen = null;
    let source = 'inbox';

    // 1. Check inbox/latest.json first if it matches filter
    const latestInboxPath = path.join(INBOX_DIR, 'latest.json');
    if (fs.existsSync(latestInboxPath)) {
      try {
        const latest = JSON.parse(fs.readFileSync(latestInboxPath, 'utf8'));
        if (matchesPacket(latest)) chosen = latest;
      } catch {
        // ignore corrupt file
      }
    }

    // 2. Otherwise search all submitted packets in inbox/*.json newest-first
    if (!chosen && fs.existsSync(INBOX_DIR)) {
      const inboxFiles = fs
        .readdirSync(INBOX_DIR)
        .filter((f) => f.endsWith('.json') && f !== 'latest.json')
        .map((f) => path.join(INBOX_DIR, f));
      const packets = [];
      for (const fp of inboxFiles) {
        try {
          const p = JSON.parse(fs.readFileSync(fp, 'utf8'));
          if (matchesPacket(p)) packets.push(p);
        } catch {
          // ignore
        }
      }
      packets.sort((a, b) => String(b.submittedAt || '').localeCompare(String(a.submittedAt || '')));
      if (packets.length) chosen = packets[0];
    }

    // 3. Fallback: latest non-empty review session in reviews/*.json
    if (!chosen && fs.existsSync(REVIEWS_DIR)) {
      source = 'reviews_draft';
      const files = fs
        .readdirSync(REVIEWS_DIR)
        .filter((f) => f.endsWith('.json'))
        .map((f) => path.join(REVIEWS_DIR, f));
      const drafts = [];
      for (const fp of files) {
        try {
          const d = JSON.parse(fs.readFileSync(fp, 'utf8'));
          if (!Array.isArray(d.notes) || d.notes.length === 0) continue;
          if (!matchesPacket(d)) continue;
          drafts.push(d);
        } catch {
          // ignore
        }
      }
      drafts.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      if (drafts.length) {
        const d = drafts[0];
        const snapshotPaths = d.notes
          .map((n) => n?.snapshotPath)
          .filter((p) => typeof p === 'string' && p.length > 0 && fs.existsSync(p));
        const lines = [
          `【视频审片修改单 · DADA Video Review（草稿自动读取）】`,
          `- 审片视频：${d.title || path.basename(d.videoPath || '')} (\`${d.videoPath || ''}\`)`,
          `- 规格参数：${d.width || ''}×${d.height || ''} · ${d.fps || ''}fps`,
          '',
          ...d.notes.map((n, i) => {
            const loc = n.category === 'global' ? '[GLOBAL]' : `[${n.timecode || ''} | F#${n.frame ?? 0}]`;
            const boxInfo = n.box ? `\n  - 框选区域：x=${n.box.px}, y=${n.box.py}, w=${n.box.pw}, h=${n.box.ph}` : '';
            const snapInfo = n.snapshotPath ? `\n  - 标注截帧图：\`${n.snapshotPath}\`` : '';
            return `${i + 1}. ${loc} [${n.category || 'fix'}] ${n.text || ''}${boxInfo}${snapInfo}`;
          }),
        ];
        chosen = {
          submittedAt: d.updatedAt,
          sessionId: d.sessionId,
          videoPath: d.videoPath,
          title: d.title,
          episodeId: d.episodeId,
          notesCount: d.notes.length,
          promptText: lines.join('\n'),
          snapshotPaths,
          notes: d.notes,
        };
      }
    }

    if (!chosen) {
      return {
        content: [
          {
            type: 'text',
            text: '当前没有找到已提交或带意见的审片记录。请用户在 Video Review 页面记录意见并点击「提交审片意见」。',
          },
        ],
      };
    }

    const snapBlock =
      chosen.snapshotPaths && chosen.snapshotPaths.length
        ? `\n\n### 标注截帧 PNG 文件（请逐张查看红框位置）\n${chosen.snapshotPaths.map((p) => `- \`${p}\``).join('\n')}`
        : '';

    return {
      content: [
        {
          type: 'text',
          text:
            `来源：${source === 'inbox' ? '用户已提交修改单' : '最新保存的审片草稿'} · 时间：${chosen.submittedAt || ''}\n\n` +
            `${chosen.promptText || ''}${snapBlock}`,
        },
      ],
      structuredContent: chosen,
    };
  }
);

// 2. Model-visible review log reader (for Point 7 post-mortem distillation)
mcp.registerTool(
  'list_review_notes',
  {
    title: 'List Video Review Notes',
    description:
      'List saved video review sessions, notes, and annotated frame snapshot paths (useful for revision handoff and post-mortem tasteLedger distillation).',
    inputSchema: {
      episodeId: z.string().optional().describe('Optional keyword to filter sessions by episodeId, title, or video path.'),
    },
  },
  async ({ episodeId } = {}) => {
    const files = fs
      .readdirSync(REVIEWS_DIR)
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(REVIEWS_DIR, f));
    const sessions = [];
    for (const fp of files) {
      try {
        const doc = JSON.parse(fs.readFileSync(fp, 'utf8'));
        if (episodeId) {
          const hay = `${doc.episodeId || ''} ${doc.title || ''} ${doc.videoPath || ''}`.toLowerCase();
          if (!hay.includes(episodeId.toLowerCase())) continue;
        }
        sessions.push({
          sessionId: doc.sessionId,
          episodeId: doc.episodeId,
          title: doc.title,
          videoPath: doc.videoPath,
          updatedAt: doc.updatedAt,
          notesCount: (doc.notes || []).length,
          notes: doc.notes || [],
        });
      } catch {
        // skip
      }
    }
    sessions.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ reviewsDir: REVIEWS_DIR, snapshotsDir: SNAPSHOTS_DIR, sessions }, null, 2),
        },
      ],
    };
  }
);

// 3. App-only tools (`visibility: ["app"]`)
const APP_ONLY_META = { ui: { visibility: ['app'] } };

registerAppTool(
  mcp,
  'app_load_video',
  {
    title: 'Load Video in Pane',
    description: 'App-only tool to switch primary or comparison video directly from the side pane.',
    inputSchema: {
      videoPath: z.string().optional(),
      compareVideoPath: z.string().optional(),
      title: z.string().optional(),
      compareTitle: z.string().optional(),
      episodeId: z.string().optional(),
      clearCompare: z.boolean().optional(),
      conversationId: z.string().optional(),
      artifactsDir: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args = {}, extra = {}) => {
    try {
      const convCtx = extractConvMeta(extra, args);
      const nextArgs = { ...args };
      if (args.clearCompare) nextArgs.compareVideoPath = '';
      const payload = await buildVideoPayload(MEDIA_ORIGIN, nextArgs, convCtx);
      return {
        content: [{ type: 'text', text: payload.empty ? 'empty' : `loaded ${payload.video.name}` }],
        structuredContent: payload,
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: String(err?.message || err) }],
      };
    }
  }
);

registerAppTool(
  mcp,
  'app_list_recent_videos',
  {
    title: 'List Recent Videos',
    description: 'App-only tool to scan recent rendered videos from local workspace directories.',
    inputSchema: {
      limit: z.number().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async ({ limit = 28 } = {}) => {
    const recentVideos = scanRecentVideos(limit);
    return {
      content: [{ type: 'text', text: `Found ${recentVideos.length} videos` }],
      structuredContent: { recentVideos },
    };
  }
);

registerAppTool(
  mcp,
  'app_save_notes',
  {
    title: 'Save Review Notes',
    description: 'App-only tool to eagerly persist review notes for the active video session.',
    inputSchema: {
      sessionId: z.string(),
      videoPath: z.string(),
      title: z.string().optional(),
      episodeId: z.string().optional(),
      compareVideoPath: z.string().optional(),
      compareTitle: z.string().optional(),
      fps: z.number().optional(),
      width: z.number().optional(),
      height: z.number().optional(),
      durationSec: z.number().optional(),
      notes: z.array(z.any()),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => handleSaveNotes(args)
);

registerAppTool(
  mcp,
  'app_archive_session',
  {
    title: 'Hide Finished Review Session from Top Strip',
    description: 'App-only tool to archive a completed session from the quick switcher strip (preserves JSON on disk for distillation).',
    inputSchema: {
      sessionId: z.string(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => handleArchiveSession(args)
);

const SHARED_DIR_RE = /^(out|output|outputs|exports|Desktop|Downloads|Movies|Videos|\d{2}[:_-]\d{2}[:_-]\d{2}|\d{4}[:_-]?\d{2}[:_-]?\d{2})$/i;
const GENERIC_VIDEO_TOKENS = new Set([
  'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'v7', 'v8', 'v9', 'v10',
  '480p', '720p', '1080p', '4k', '30fps', '50fps', '60fps', '480p60', '1080p60',
  'mp4', 'mov', 'webm', 'final', 'review', 'preview', 'draft', 'out', 'video',
  '审片', '审片版', '预览', '精修', '精修预览', '成片', '终版', '初版', '新版',
]);

function extractProjectTokens(fileName) {
  const stem = path
    .basename(fileName, path.extname(fileName))
    .replace(/([a-zA-Z])(\d+p\d*)/g, '$1_$2')
    .replace(/(v\d+)/gi, '_$1_');
  const raw = stem
    .toLowerCase()
    .split(/[\s_\-·.,/\\()（）【】[\]]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && !GENERIC_VIDEO_TOKENS.has(s) && !/^v\d+$/.test(s) && !/^\d+p\d*$/.test(s));
  return new Set(raw);
}

function looksLikeSameProject(curName, candName, curDirName) {
  const tA = extractProjectTokens(curName);
  const tB = extractProjectTokens(candName);
  for (const tok of tA) {
    if (tB.has(tok)) return true;
    for (const b of tB) {
      if (tok.length >= 4 && b.length >= 4 && (tok.includes(b) || b.includes(tok))) return true;
    }
  }
  // If inside a dedicated project folder (not a shared date/out/inbox folder), allow any newer export
  if (!SHARED_DIR_RE.test(curDirName) && tA.size === 0) return true;
  return false;
}

async function handleRefreshLatest(
  {
    currentVideoPath = '',
    currentTitle = '',
    currentMtimeMs = 0,
    currentOpenedAt = '',
    episodeId = '',
    compareModeActive = false,
    currentComparePath = '',
    peekOnly = false,
    conversationId = '',
    artifactsDir = '',
  } = {},
  extra = {}
) {
  try {
      const convCtx = extractConvMeta(extra, { conversationId, artifactsDir });
      const recentVideos = scanRecentVideos(24);
      const activeSessions = listActiveSessions(recentVideos);

      // 0. HIGHEST PRIORITY: Resolve directly from THIS exact conversation (per-conv binding + live transcript.jsonl)!
      if (convCtx.convId) {
        const convTarget = resolveBestVideoForConversation(convCtx.convId, convCtx.artifactsDir);
        if (convTarget?.videoPath && fs.existsSync(convTarget.videoPath)) {
          const targetAbs = path.resolve(convTarget.videoPath);
          const curAbs = currentVideoPath ? path.resolve(currentVideoPath) : '';
          if (targetAbs !== curAbs) {
            const probe = await probeVideo(targetAbs, 0);
            if (probe.durationSec > 0) {
              if (peekOnly) {
                return {
                  content: [{ type: 'text', text: `available ${path.basename(targetAbs)}` }],
                  structuredContent: {
                    status: 'available',
                    newName: convTarget.title || path.basename(targetAbs),
                    newPath: targetAbs,
                    activeSessions,
                    recentVideos,
                  },
                };
              }
              const payload = await buildVideoPayload(
                MEDIA_ORIGIN,
                {
                  videoPath: targetAbs,
                  title: convTarget.title || undefined,
                  episodeId: convTarget.episodeId || undefined,
                },
                convCtx
              );
              return {
                content: [{ type: 'text', text: `synced conversation video ${path.basename(targetAbs)}` }],
                structuredContent: {
                  status: 'upgraded',
                  newName: payload.video?.title || path.basename(targetAbs),
                  payload,
                },
              };
            }
          }
        }
      }

      // If nothing is open yet, just load the best available video for this conversation
      if (!currentVideoPath || !fs.existsSync(currentVideoPath)) {
        if (peekOnly) {
          return {
            content: [{ type: 'text', text: 'up_to_date' }],
            structuredContent: { status: 'up_to_date', activeSessions, recentVideos },
          };
        }
        const payload = await buildVideoPayload(MEDIA_ORIGIN, {}, convCtx);
        return {
          content: [{ type: 'text', text: 'refreshed' }],
          structuredContent: { status: payload.empty ? 'up_to_date' : 'upgraded', payload },
        };
      }

      const absCur = path.resolve(currentVideoPath);
      const absCmp = currentComparePath ? path.resolve(currentComparePath) : '';
      const curStat = fs.statSync(absCur);
      const baseMtime = currentMtimeMs > 0 ? currentMtimeMs : curStat.mtimeMs;
      const openedAtMs = currentOpenedAt ? Date.parse(currentOpenedAt) || 0 : 0;
      const thresholdMs = peekOnly && openedAtMs > 0 ? Math.max(baseMtime, openedAtMs) : baseMtime;
      const curDir = path.dirname(absCur);
      const curDirName = path.basename(curDir);
      const curName = path.basename(absCur);

      // 1. Collect candidate newer video files for THIS same project
      const candidates = [];
      const seenCand = new Set([absCur, absCmp]);

      // 1a. Same directory scan (catches v2 -> v3, 480p -> 1080p, etc. without jumping to unrelated videos in shared folders)
      try {
        for (const ent of fs.readdirSync(curDir, { withFileTypes: true })) {
          if (!ent.isFile() || ent.name.startsWith('.')) continue;
          const ext = path.extname(ent.name).toLowerCase();
          if (!VIDEO_EXTS.has(ext) || SKIP_FILE_RE.test(ent.name)) continue;
          const full = path.resolve(curDir, ent.name);
          if (seenCand.has(full)) continue;
          if (!looksLikeSameProject(curName, ent.name, curDirName)) continue;
          try {
            const st = fs.statSync(full);
            if (st.size < 300 * 1024) continue;
            if (st.mtimeMs > thresholdMs + 500) {
              seenCand.add(full);
              candidates.push({ path: full, mtimeMs: st.mtimeMs, title: '', source: 'same_dir' });
            }
          } catch {
            // skip unreadable
          }
        }
      } catch {
        // skip dir read error
      }

      // 1b. Sessions pushed with the same episodeId (even if exported to another output folder)
      if (episodeId) {
        for (const s of activeSessions) {
          if (!s.videoPath || !fs.existsSync(s.videoPath)) continue;
          const full = path.resolve(s.videoPath);
          if (seenCand.has(full)) continue;
          if (s.episodeId === episodeId && (s.mtimeMs || 0) > thresholdMs + 500) {
            seenCand.add(full);
            candidates.push({
              path: full,
              mtimeMs: s.mtimeMs || 0,
              title: s.title || '',
              source: 'same_episode',
            });
          }
        }
      }

      candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);

      // Check newest candidate first
      if (candidates.length > 0) {
        const best = candidates[0];
        const probe = await probeVideo(best.path, 0);
        if (!probe.durationSec || probe.durationSec <= 0) {
          return {
            content: [{ type: 'text', text: `rendering ${path.basename(best.path)}` }],
            structuredContent: {
              status: 'rendering',
              renderingName: path.basename(best.path),
              activeSessions,
              recentVideos,
            },
          };
        }

        if (peekOnly) {
          return {
            content: [{ type: 'text', text: `available ${path.basename(best.path)}` }],
            structuredContent: {
              status: 'available',
              newName: path.basename(best.path),
              newPath: best.path,
              activeSessions,
              recentVideos,
            },
          };
        }

        // Always load the single latest video cleanly (never force split-screen compare)
        const payload = await buildVideoPayload(
          MEDIA_ORIGIN,
          {
            videoPath: best.path,
            title: best.title || path.basename(best.path),
            episodeId: episodeId || undefined,
          },
          convCtx
        );
        return {
          content: [{ type: 'text', text: `upgraded to ${path.basename(best.path)}` }],
          structuredContent: {
            status: 'upgraded',
            newName: path.basename(best.path),
            shiftedCompare: false,
            payload,
          },
        };
      }

      // 2. Check if the exact same video file was overwritten in place
      if (curStat.mtimeMs > thresholdMs + 500) {
        const probe = await probeVideo(absCur, 0);
        if (!probe.durationSec || probe.durationSec <= 0) {
          return {
            content: [{ type: 'text', text: `rendering ${path.basename(absCur)}` }],
            structuredContent: {
              status: 'rendering',
              renderingName: path.basename(absCur),
              activeSessions,
              recentVideos,
            },
          };
        }
        if (peekOnly) {
          return {
            content: [{ type: 'text', text: `available ${path.basename(absCur)}` }],
            structuredContent: {
              status: 'available',
              newName: path.basename(absCur),
              newPath: absCur,
              activeSessions,
              recentVideos,
            },
          };
        }
        const payload = await buildVideoPayload(
          MEDIA_ORIGIN,
          {
            videoPath: absCur,
            title: currentTitle || undefined,
            episodeId: episodeId || undefined,
          },
          convCtx
        );
        return {
          content: [{ type: 'text', text: `reloaded ${path.basename(absCur)}` }],
          structuredContent: {
            status: 'reloaded_same',
            newName: path.basename(absCur),
            payload,
          },
        };
      }

      // 3. Only if we have NO conversationId at all, allow fallback check on last-session.json
      if (!peekOnly && !convCtx.convId) {
        const last = loadLastSessionRef();
        const lastPath = last?.videoPath ? path.resolve(last.videoPath) : '';
        const lastOpenedMs = Date.parse(last?.openedAt || last?.updatedAt || '') || 0;
        const curOpenedMs = Date.parse(currentOpenedAt || '') || 0;
        if (lastPath && lastPath !== absCur && fs.existsSync(lastPath) && lastOpenedMs > curOpenedMs + 500) {
          const payload = await buildVideoPayload(MEDIA_ORIGIN, {
            videoPath: lastPath,
            title: last.title || undefined,
            episodeId: last.episodeId || undefined,
          });
          return {
            content: [{ type: 'text', text: `switched to pushed ${path.basename(lastPath)}` }],
            structuredContent: {
              status: 'upgraded',
              newName: last.title || path.basename(lastPath),
              payload,
            },
          };
        }
      }

      // 4. No newer version in this project yet — still return refreshed sessions/recent list
      return {
        content: [{ type: 'text', text: 'up_to_date' }],
        structuredContent: {
          status: 'up_to_date',
          activeSessions,
          recentVideos,
        },
      };
    } catch (err) {
      return {
        isError: true,
        content: [{ type: 'text', text: String(err?.message || err) }],
      };
    }
}

registerAppTool(
  mcp,
  'app_refresh_latest',
  {
    title: 'Refresh & Load Newly Rendered Revision',
    description:
      'App-only tool to check the current project directory and active episode sessions for a newly rendered video revision (e.g. v2 -> v3) or an updated file in place, and load it immediately.',
    inputSchema: {
      currentVideoPath: z.string().optional(),
      currentTitle: z.string().optional(),
      currentMtimeMs: z.number().optional(),
      currentOpenedAt: z.string().optional(),
      episodeId: z.string().optional(),
      compareModeActive: z.boolean().optional(),
      currentComparePath: z.string().optional(),
      peekOnly: z.boolean().optional(),
      conversationId: z.string().optional(),
      artifactsDir: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args = {}, extra = {}) => handleRefreshLatest(args, extra)
);

registerAppTool(
  mcp,
  'app_save_snapshot',
  {
    title: 'Save Annotated Frame Snapshot',
    description: 'App-only tool to write a base64 PNG annotated frame snapshot to disk.',
    inputSchema: {
      sessionId: z.string(),
      noteId: z.string(),
      dataUrl: z.string(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => handleSaveSnapshot(args)
);

registerAppTool(
  mcp,
  'app_pick_local_file',
  {
    title: 'Browse Local Video via Finder',
    description: 'App-only tool to open macOS native Finder file picker for video files.',
    inputSchema: {
      prompt: z.string().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args) => handlePickLocalFile(args)
);

// ---------- GitHub Update Checker (6h cached, offline-safe) ----------

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .slice(0, 3)
      .map((n) => {
        const num = Number.parseInt(n, 10);
        return Number.isFinite(num) && num >= 0 ? num : 0;
      });
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

async function fetchJsonWithTimeout(url, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': `dada-video-review/${PKG_VERSION}`,
        'Cache-Control': 'no-cache',
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function handleCheckUpdate({ force = false } = {}) {
  const nowMs = Date.now();
  const buildResult = ({ ok, offline, disabled, latestVersion, checkedAt }) => {
    const cleanLatest = String(latestVersion || '').trim().replace(/^v/i, '');
    const hasUpdate = Boolean(cleanLatest) && compareSemver(cleanLatest, PKG_VERSION) > 0;
    const displayVer = cleanLatest || PKG_VERSION;
    const structuredContent = {
      ok: Boolean(ok),
      offline: Boolean(offline),
      disabled: Boolean(disabled),
      currentVersion: PKG_VERSION,
      latestVersion: cleanLatest || PKG_VERSION,
      hasUpdate,
      repoUrl: REPO_WEB_URL,
      installDir: PLUGIN_ROOT,
      updateCmd: `cd "${PLUGIN_ROOT}" && git pull && npm run build`,
      agentPrompt: `请帮我更新本地的 dada-video-review 审片插件到最新版（v${displayVer}）：进入 ${PLUGIN_ROOT} 执行 git pull && node scripts/install.mjs --clients auto，并自检 dist/app.html 与 src/server.mjs，完成后告诉我是否需要重启客户端。`,
      checkedAt: checkedAt || new Date(nowMs).toISOString(),
    };
    const summary = disabled
      ? `Update check disabled (v${PKG_VERSION})`
      : offline
        ? `Update check offline (v${PKG_VERSION})`
        : hasUpdate
          ? `Update available: v${PKG_VERSION} -> v${cleanLatest}`
          : `Up to date (v${PKG_VERSION})`;
    return {
      content: [{ type: 'text', text: summary }],
      structuredContent,
    };
  };

  if (process.env.DADA_REVIEW_NO_UPDATE_CHECK === '1') {
    return buildResult({ ok: true, offline: false, disabled: true, latestVersion: PKG_VERSION });
  }

  if (!force) {
    try {
      if (fs.existsSync(UPDATE_CACHE_PATH)) {
        const cached = JSON.parse(fs.readFileSync(UPDATE_CACHE_PATH, 'utf8'));
        const cachedMs = cached?.checkedAt ? Date.parse(cached.checkedAt) || 0 : 0;
        if (cached?.latestVersion && nowMs - cachedMs < UPDATE_CHECK_TTL_MS) {
          return buildResult({
            ok: true,
            offline: false,
            disabled: false,
            latestVersion: cached.latestVersion,
            checkedAt: cached.checkedAt,
          });
        }
      }
    } catch {
      // ignore corrupted cache
    }
  }

  let latestVersion = '';
  try {
    const pkg = await fetchJsonWithTimeout(RAW_PKG_URL, 4000);
    if (typeof pkg?.version === 'string' && pkg.version.trim()) {
      latestVersion = pkg.version.trim().replace(/^v/i, '');
    }
  } catch {
    // fallback to GitHub releases API below
  }

  if (!latestVersion) {
    try {
      const rel = await fetchJsonWithTimeout(LATEST_RELEASE_API_URL, 4000);
      if (typeof rel?.tag_name === 'string' && rel.tag_name.trim()) {
        latestVersion = rel.tag_name.trim().replace(/^v/i, '');
      }
    } catch {
      // offline or unreachable
    }
  }

  if (!latestVersion) {
    return buildResult({ ok: false, offline: true, disabled: false, latestVersion: PKG_VERSION });
  }

  const checkedAt = new Date(nowMs).toISOString();
  try {
    fs.writeFileSync(
      UPDATE_CACHE_PATH,
      JSON.stringify({ checkedAt, latestVersion }, null, 2),
      'utf8'
    );
  } catch {
    // non-fatal if data dir is read-only
  }

  return buildResult({
    ok: true,
    offline: false,
    disabled: false,
    latestVersion,
    checkedAt,
  });
}

registerAppTool(
  mcp,
  'app_check_update',
  {
    title: 'Check for Plugin Updates',
    description: 'App-only tool to check GitHub for a newer version of DADA Video Review (6h cached, offline-safe).',
    inputSchema: {
      force: z.boolean().optional(),
    },
    _meta: APP_ONLY_META,
  },
  async (args = {}) => handleCheckUpdate(args)
);

if (STANDALONE_MODE) {
  const initArgs = STANDALONE_VIDEO ? { videoPath: path.resolve(STANDALONE_VIDEO) } : {};
  const payload = await buildVideoPayload(MEDIA_ORIGIN, initArgs);
  if (!payload.empty && payload.video?.path) {
    lastOpenedRef = {
      videoPath: payload.video.path,
      title: payload.video.title || '',
      episodeId: payload.episodeId || '',
      compareVideoPath: payload.compareVideo?.path || '',
      compareTitle: payload.compareVideo?.title || '',
    };
  }
  const reviewUrl = buildReviewUrl(MEDIA_ORIGIN);
  process.stderr.write(`DADA Video Review Studio running at: ${reviewUrl}\n`);
  openUrlInBrowser(reviewUrl);
} else {
  const transport = new StdioServerTransport();
  await mcp.connect(transport);
}
