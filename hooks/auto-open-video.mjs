#!/usr/bin/env node
/**
 * Antigravity Stop Hook for DADA Video Review.
 *
 * When an agent turn finishes normally (`NO_TOOL_CALL`, `fullyIdle`, not already
 * a hook continuation), scans ONLY the current turn's transcript tail for any
 * freshly produced user-facing local video file (`.mp4`/`.mov`/`.webm`/`.m4v`
 * modified within the last 12 minutes, >= 300 KB, non-intermediate).
 *
 * If a brand-new playable video was produced in this turn and the agent has NOT
 * yet called `open_video_review` on it, asks the agent loop to continue for one
 * quick step to call `open_video_review(videoPath=...)` so Antigravity
 * automatically pops the right split pane open.
 */

import fs from 'node:fs';
import path from 'node:path';

const FRESH_WINDOW_MS = 12 * 60 * 1000;
const MIN_VIDEO_BYTES = 300 * 1024;
const SKIP_DIR_RE =
  /\/(final_segments|segments|subclips[^/]*|clips[^/]*|parts|tmp|temp|cache|thumbnails|broll|raw|footage|scratch|node_modules)\//i;
const SKIP_FILE_RE =
  /^(seg\d*[_-]|clip\d*[_-]|chunk\d*[_-]|part\d*[_-]|tmp[_-]|patch\d*[_-]|concat[_-])|(_nocap|_silent|_nosound|_video_only|_matte|_alpha|_mask|_raw|_patch|_head|_tail)\./i;

// Matches absolute local video paths (plain or inside file:// links)
const VIDEO_PATH_RE =
  /(?:file:\/\/)?(\/(?:Volumes|Users|home|mnt)\/[^\s"'`<>()|\[\]{}]+?\.(?:mp4|mov|webm|m4v))/gi;

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => {
      data += chunk;
    });
    process.stdin.on('end', () => resolve(data));
    process.stdin.on('error', () => resolve(''));
  });
}

function decodeCandidate(raw) {
  let cleaned = String(raw || '').trim().replace(/[),.;:!?]+$/, '');
  try {
    if (cleaned.includes('%')) cleaned = decodeURIComponent(cleaned);
  } catch {
    // keep raw if malformed percent-encoding
  }
  return cleaned;
}

function extractPathsFromText(text, outSet) {
  if (!text || typeof text !== 'string') return;
  let m;
  VIDEO_PATH_RE.lastIndex = 0;
  while ((m = VIDEO_PATH_RE.exec(text)) !== null) {
    const p = decodeCandidate(m[1]);
    if (p) outSet.add(p);
  }
}

function loadHookState(statePath) {
  if (!statePath || !fs.existsSync(statePath)) return { opened: {} };
  try {
    const d = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    return d && typeof d === 'object' && d.opened ? d : { opened: {} };
  } catch {
    return { opened: {} };
  }
}

function saveHookState(statePath, state) {
  if (!statePath) return;
  try {
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    // Prune older entries beyond 60 keys
    const entries = Object.entries(state.opened || {});
    if (entries.length > 60) {
      state.opened = Object.fromEntries(entries.slice(-40));
    }
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  } catch {
    // non-fatal
  }
}

async function main() {
  const raw = await readStdin();
  if (!raw.trim()) {
    process.stdout.write('{}');
    return;
  }

  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    process.stdout.write('{}');
    return;
  }

  // Only fire on clean normal completion, never loop on continuation
  if (
    input.terminationReason !== 'NO_TOOL_CALL' ||
    input.continuationActive === true ||
    input.fullyIdle === false
  ) {
    process.stdout.write('{}');
    return;
  }

  const transcriptPath = input.transcriptPath;
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    process.stdout.write('{}');
    return;
  }

  const lines = fs.readFileSync(transcriptPath, 'utf8').trim().split('\n').filter(Boolean);
  if (!lines.length) {
    process.stdout.write('{}');
    return;
  }

  // Find the start of the current turn (last USER_INPUT step)
  let turnStartIdx = 0;
  const parsed = [];
  for (let i = 0; i < lines.length; i++) {
    try {
      const obj = JSON.parse(lines[i]);
      parsed.push(obj);
      if (obj.type === 'USER_INPUT' || obj.source === 'USER_EXPLICIT') {
        turnStartIdx = parsed.length - 1;
      }
    } catch {
      // skip malformed line
    }
  }

  const turnSteps = parsed.slice(turnStartIdx);
  if (turnSteps.length <= 1) {
    process.stdout.write('{}');
    return;
  }

  const openedInTurn = new Set();
  let openedEmptyInTurn = false;
  const candidatePaths = new Set();

  // Inspect MODEL steps after the USER_INPUT of this turn:
  // - Check all tool_calls to see if open_video_review was already called;
  // - Extract deliverable video paths ONLY from assistant PLANNER_RESPONSE replies (not diagnostic shell stdout)
  for (let i = 1; i < turnSteps.length; i++) {
    const step = turnSteps[i];
    if (Array.isArray(step.tool_calls)) {
      for (const tc of step.tool_calls) {
        const tcStr = JSON.stringify(tc);
        if (tcStr.includes('open_video_review')) {
          const vp = tc?.args?.Arguments?.videoPath || tc?.arguments?.Arguments?.videoPath || tc?.args?.videoPath;
          if (typeof vp === 'string' && vp.trim()) {
            openedInTurn.add(path.resolve(vp.trim()));
          } else {
            openedEmptyInTurn = true;
          }
        }
      }
    }
    if (step.type === 'PLANNER_RESPONSE') {
      if (typeof step.content === 'string') {
        extractPathsFromText(step.content, candidatePaths);
      }
      if (typeof step.response === 'string') {
        extractPathsFromText(step.response, candidatePaths);
      }
    }
  }

  const statePath = input.artifactDirectoryPath
    ? path.join(input.artifactDirectoryPath, 'scratch', '.dada_video_review_auto_open.json')
    : '';
  const hookState = loadHookState(statePath);

  // Record any videos already opened this turn
  let stateDirty = false;
  for (const op of openedInTurn) {
    try {
      const st = fs.statSync(op);
      hookState.opened[op] = Math.round(st.mtimeMs);
      stateDirty = true;
    } catch {
      // ignore
    }
  }

  if (openedEmptyInTurn && candidatePaths.size === 0) {
    if (stateDirty) saveHookState(statePath, hookState);
    process.stdout.write('{}');
    return;
  }

  const now = Date.now();
  const freshCandidates = [];

  for (const rawPath of candidatePaths) {
    const abs = path.resolve(rawPath);
    if (abs.startsWith('/tmp/') || abs.startsWith('/private/tmp/')) continue;
    if (SKIP_DIR_RE.test(abs)) continue;
    const base = path.basename(abs);
    if (SKIP_FILE_RE.test(base)) continue;
    if (openedInTurn.has(abs)) continue;

    try {
      const st = fs.statSync(abs);
      if (!st.isFile() || st.size < MIN_VIDEO_BYTES) continue;
      if (now - st.mtimeMs > FRESH_WINDOW_MS) continue;
      const mtimeRounded = Math.round(st.mtimeMs);
      if (hookState.opened[abs] && Math.abs(hookState.opened[abs] - mtimeRounded) < 1000) {
        continue;
      }
      freshCandidates.push({ path: abs, mtimeMs: st.mtimeMs, mtimeRounded });
    } catch {
      // file does not exist
    }
  }

  if (!freshCandidates.length) {
    if (stateDirty) saveHookState(statePath, hookState);
    process.stdout.write('{}');
    return;
  }

  // Pick the newest freshly rendered deliverable video
  freshCandidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  const best = freshCandidates[0];
  hookState.opened[best.path] = best.mtimeRounded;
  saveHookState(statePath, hookState);

  const title = path.basename(best.path, path.extname(best.path));
  const out = {
    decision: 'continue',
    reason:
      `检测到本轮对话刚产出新的视频文件 \`${best.path}\`，但尚未推送到右侧审片分屏。` +
      `请立即调用 \`dada-video-review_review\` 的 \`open_video_review\`（传入 \`videoPath: "${best.path}"\` 与 \`title: "${title}"\`）自动在右侧分屏打开该视频，完成后用一句话简短确认即可。`,
  };
  process.stdout.write(JSON.stringify(out));
}

main().catch(() => {
  process.stdout.write('{}');
});
