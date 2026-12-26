#!/usr/bin/env node
/**
 * DADA Video Review — Universal Cross-Client Installer (Zero Dependencies)
 *
 * Detects and installs DADA Video Review for:
 *   - Antigravity   (native right split-pane MCP App plugin)
 *   - Claude Code   (MCP server + Skill + CLAUDE.md rule)
 *   - Codex         (MCP server + Skill + AGENTS.md rule)
 *   - WorkBuddy     (MCP server + Skill)
 *   - Generic       (~/.agents/skills symlink + JSON snippet for Cursor/Windsurf/Cline/OpenCode)
 *
 * Usage:
 *   node scripts/install.mjs [options]
 *
 * Options:
 *   --clients <auto|all|list>  Comma-separated: antigravity,codex,claude,workbuddy,generic (default: auto)
 *   --data-dir <path>          Override shared review/snapshot storage directory
 *   --dry-run                  Preview planned changes without writing files or running npm
 *   --skip-build               Skip `npm install` and `npm run build`
 *   --help                     Show this help text
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const HOME = os.homedir();
const NODE_BIN = process.execPath;
const SERVER_PATH = path.join(REPO_ROOT, 'src', 'server.mjs');
const SKILL_SRC = path.join(REPO_ROOT, 'skills', 'dada-video-review');

const RULE_START = '<!-- DADA-VIDEO-REVIEW:START -->';
const RULE_END = '<!-- DADA-VIDEO-REVIEW:END -->';
const VALID_CLIENTS = new Set(['antigravity', 'claude', 'codex', 'workbuddy', 'generic']);

function printHelp() {
  console.log(`DADA Video Review — Universal Cross-Client Installer

Usage:
  node scripts/install.mjs [options]

Options:
  --clients <auto|all|list>  auto (default), all, or comma list:
                             antigravity,claude,codex,workbuddy,generic
  --data-dir <path>          Override shared review & snapshot data dir
  --dry-run                  Show planned actions without modifying anything
  --skip-build               Skip npm install && npm run build
  --help                     Show this help message
`);
}

function parseArgs(argv) {
  const opts = {
    clients: 'auto',
    dataDir: '',
    dryRun: false,
    skipBuild: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--skip-build') opts.skipBuild = true;
    else if (a === '--clients' && argv[i + 1]) opts.clients = argv[++i];
    else if (a.startsWith('--clients=')) opts.clients = a.slice('--clients='.length);
    else if (a === '--data-dir' && argv[i + 1]) opts.dataDir = argv[++i];
    else if (a.startsWith('--data-dir=')) opts.dataDir = a.slice('--data-dir='.length);
  }
  return opts;
}

function commandExists(cmd) {
  const checker = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(checker, [cmd], { stdio: 'ignore' });
  return res.status === 0;
}

function safeExists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function sameRealPath(a, b) {
  try {
    return fs.realpathSync(a) === fs.realpathSync(b);
  } catch {
    return path.resolve(a) === path.resolve(b);
  }
}

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function backupFile(filePath, dryRun) {
  if (!fs.existsSync(filePath)) return null;
  const bak = `${filePath}.bak.${stamp()}`;
  if (!dryRun) {
    fs.copyFileSync(filePath, bak);
  }
  return bak;
}

function writeAtomic(filePath, content, dryRun) {
  if (dryRun) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, filePath);
}

function ensureSymlink(src, dest, dryRun) {
  if (safeExists(dest)) {
    try {
      const st = fs.lstatSync(dest);
      if (st.isSymbolicLink()) {
        const target = fs.readlinkSync(dest);
        const resolved = path.resolve(path.dirname(dest), target);
        if (sameRealPath(resolved, src)) {
          return { action: 'unchanged', dest };
        }
        if (!dryRun) fs.unlinkSync(dest);
      } else if (sameRealPath(dest, src)) {
        return { action: 'unchanged', dest };
      } else {
        return { action: 'skipped_existing_dir', dest };
      }
    } catch {
      return { action: 'skipped_existing_dir', dest };
    }
  }
  if (dryRun) return { action: 'would_link', dest };
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  try {
    fs.symlinkSync(src, dest, process.platform === 'win32' ? 'junction' : 'dir');
    return { action: 'linked', dest };
  } catch {
    fs.cpSync(src, dest, { recursive: true });
    return { action: 'copied', dest };
  }
}

function buildRuleBlock() {
  return `${RULE_START}
## DADA Video Review (Auto-Open & Revision Workflow)
- Whenever a new playable user-facing video file (\`.mp4\`, \`.mov\`, \`.webm\`, \`.m4v\`) is generated, rendered, or exported for review, call \`open_video_review\` with the exact absolute \`videoPath\`, a concise \`title\`, and an \`episodeId\`.
- Default to single-screen mode (omit \`compareVideoPath\`); only enable comparison when explicitly asked.
- Do NOT auto-open intermediate artifacts (\`seg*\`, \`clip*\`, \`part1_*\`, \`final_segments/\`, \`*_silent*\`, \`*_nocap*\`, \`*_matte.webm\`, or \`/tmp/\` files).
- When the user says "按审片意见改" without pasting notes, call \`get_review_feedback\` to fetch the latest structured review packet and inspect every annotated PNG frame before editing.
- Revision rules: only modify requested items; offer 2 options for subjective feel notes; export incremented versions without overwriting; report changes item-by-item with timestamps and refresh the review view.
${RULE_END}`;
}

function upsertRuleFile(filePath, dryRun) {
  const block = buildRuleBlock();
  let existing = '';
  if (fs.existsSync(filePath)) {
    existing = fs.readFileSync(filePath, 'utf8');
  }
  let next;
  const startIdx = existing.indexOf(RULE_START);
  const endIdx = existing.indexOf(RULE_END);
  if (startIdx >= 0 && endIdx > startIdx) {
    next =
      existing.slice(0, startIdx) +
      block +
      existing.slice(endIdx + RULE_END.length);
  } else if (existing.trim()) {
    next = `${existing.replace(/\s*$/, '')}\n\n${block}\n`;
  } else {
    next = `${block}\n`;
  }
  if (next === existing) return 'unchanged';
  if (fs.existsSync(filePath)) backupFile(filePath, dryRun);
  writeAtomic(filePath, next, dryRun);
  return dryRun ? 'would_update' : 'updated';
}

function tomlString(s) {
  return JSON.stringify(String(s));
}

function upsertTomlServerSection(filePath, serverName, entry, dryRun) {
  const sectionHeader = `[mcp_servers.${serverName}]`;
  const blockLines = [
    sectionHeader,
    `command = ${tomlString(entry.command)}`,
    `args = [${entry.args.map(tomlString).join(', ')}]`,
  ];
  const block = blockLines.join('\n');

  let existing = '';
  if (fs.existsSync(filePath)) {
    existing = fs.readFileSync(filePath, 'utf8');
  }

  // Remove any existing [mcp_servers.<serverName>] table up to the next top-level [...] header
  const escaped = serverName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sectionRe = new RegExp(
    `(^|\\r?\\n)\\[mcp_servers\\.${escaped}\\][^\\n]*(?:\\r?\\n(?!\\[)[^\\n]*)*`,
    'g'
  );
  let next;
  if (sectionRe.test(existing)) {
    next = existing.replace(sectionRe, `$1${block}`);
    if (!next.endsWith('\n')) next += '\n';
  } else if (existing.trim()) {
    next = `${existing.replace(/\s*$/, '')}\n\n${block}\n`;
  } else {
    next = `${block}\n`;
  }

  if (next === existing) return 'unchanged';
  if (fs.existsSync(filePath)) backupFile(filePath, dryRun);
  writeAtomic(filePath, next, dryRun);
  return dryRun ? 'would_update' : 'updated';
}

function mergeJsonMcpServer(filePath, serverName, entry, dryRun) {
  let obj = {};
  if (fs.existsSync(filePath)) {
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    if (raw) {
      obj = JSON.parse(raw);
    }
  }
  if (!obj.mcpServers || typeof obj.mcpServers !== 'object') {
    obj.mcpServers = {};
  }
  const prev = JSON.stringify(obj.mcpServers[serverName] || null);
  const curr = JSON.stringify(entry);
  if (prev === curr) return 'unchanged';
  obj.mcpServers[serverName] = entry;
  if (fs.existsSync(filePath)) backupFile(filePath, dryRun);
  writeAtomic(filePath, JSON.stringify(obj, null, 2) + '\n', dryRun);
  return dryRun ? 'would_update' : 'updated';
}

function detectClients(spec) {
  const normalized = spec.trim().toLowerCase();
  if (normalized === 'all') {
    return ['antigravity', 'claude', 'codex', 'workbuddy', 'generic'];
  }
  if (normalized && normalized !== 'auto') {
    const chosen = normalized
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const invalid = chosen.filter((c) => !VALID_CLIENTS.has(c));
    if (invalid.length) {
      throw new Error(`Unknown client(s): ${invalid.join(', ')}. Valid: ${[...VALID_CLIENTS].join(', ')}`);
    }
    return [...new Set(chosen)];
  }
  const detected = [];
  if (fs.existsSync(path.join(HOME, '.gemini', 'config'))) detected.push('antigravity');
  if (fs.existsSync(path.join(HOME, '.claude')) || commandExists('claude')) detected.push('claude');
  if (fs.existsSync(path.join(HOME, '.codex')) || commandExists('codex')) detected.push('codex');
  if (fs.existsSync(path.join(HOME, '.workbuddy'))) detected.push('workbuddy');
  detected.push('generic');
  return detected;
}

function runBuild(dryRun) {
  const distHtml = path.join(REPO_ROOT, 'dist', 'app.html');
  if (dryRun) {
    console.log(`[dry-run] Would run: npm install --no-audit --no-fund && npm run build`);
    return;
  }
  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  console.log('→ Installing dependencies...');
  execFileSync(npmCmd, ['install', '--no-audit', '--no-fund'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
  console.log('→ Building self-contained UI bundle...');
  execFileSync(npmCmd, ['run', 'build'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
  if (!fs.existsSync(distHtml)) {
    throw new Error(`Build succeeded but ${distHtml} was not created.`);
  }
  if (process.platform !== 'win32') {
    for (const rel of ['bin/dada-video-review', 'src/server.mjs', 'hooks/auto-open-video.mjs']) {
      const full = path.join(REPO_ROOT, rel);
      if (fs.existsSync(full)) fs.chmodSync(full, 0o755);
    }
  }
}

function installAntigravity(dryRun) {
  const target = path.join(HOME, '.gemini', 'config', 'plugins', 'dada-video-review');
  if (sameRealPath(REPO_ROOT, target)) {
    return { client: 'antigravity', status: 'in_place', detail: target };
  }
  const res = ensureSymlink(REPO_ROOT, target, dryRun);
  return {
    client: 'antigravity',
    status: res.action,
    detail: `${res.dest} (restart/reload Antigravity if newly added; config.json untouched)`,
  };
}

function installClaude(dataDir, dryRun) {
  const args = [SERVER_PATH, '--client', 'claude_code', '--data-dir', dataDir];
  let mcpStatus = '';
  const hasClaudeCli = commandExists('claude');
  if (hasClaudeCli) {
    if (dryRun) {
      mcpStatus = `would run: claude mcp add --scope user dada_video_review -- ${NODE_BIN} ${args.join(' ')}`;
    } else {
      spawnSync('claude', ['mcp', 'remove', 'dada_video_review', '-s', 'user'], { stdio: 'ignore' });
      const res = spawnSync('claude', ['mcp', 'add', '--scope', 'user', 'dada_video_review', '--', NODE_BIN, ...args], {
        encoding: 'utf8',
      });
      if (res.status === 0) {
        mcpStatus = 'registered via claude CLI';
      } else {
        const cfg = path.join(HOME, '.claude.json');
        const m = mergeJsonMcpServer(cfg, 'dada_video_review', { command: NODE_BIN, args }, dryRun);
        mcpStatus = `fallback ~/.claude.json (${m})`;
      }
    }
  } else {
    const cfg = path.join(HOME, '.claude.json');
    const m = mergeJsonMcpServer(cfg, 'dada_video_review', { command: NODE_BIN, args }, dryRun);
    mcpStatus = `~/.claude.json (${m})`;
  }
  const skill = ensureSymlink(SKILL_SRC, path.join(HOME, '.claude', 'skills', 'dada-video-review'), dryRun);
  const rule = upsertRuleFile(path.join(HOME, '.claude', 'CLAUDE.md'), dryRun);
  return { client: 'claude', status: mcpStatus, detail: `skill=${skill.action}, CLAUDE.md=${rule}` };
}

function installCodex(dataDir, dryRun) {
  const cfg = path.join(HOME, '.codex', 'config.toml');
  const args = [SERVER_PATH, '--client', 'codex', '--data-dir', dataDir];
  const mcpStatus = upsertTomlServerSection(cfg, 'dada_video_review', { command: NODE_BIN, args }, dryRun);
  const skill = ensureSymlink(SKILL_SRC, path.join(HOME, '.codex', 'skills', 'dada-video-review'), dryRun);
  const rule = upsertRuleFile(path.join(HOME, '.codex', 'AGENTS.md'), dryRun);
  return { client: 'codex', status: `config.toml (${mcpStatus})`, detail: `skill=${skill.action}, AGENTS.md=${rule}` };
}

function installWorkBuddy(dataDir, dryRun) {
  const cfg = path.join(HOME, '.workbuddy', 'mcp.json');
  const args = [SERVER_PATH, '--client', 'workbuddy', '--data-dir', dataDir];
  const mcpStatus = mergeJsonMcpServer(cfg, 'dada_video_review', { command: NODE_BIN, args }, dryRun);
  const skill = ensureSymlink(SKILL_SRC, path.join(HOME, '.workbuddy', 'skills', 'dada-video-review'), dryRun);
  return {
    client: 'workbuddy',
    status: `mcp.json (${mcpStatus})`,
    detail: `skill=${skill.action} (mcp-approvals.json untouched)`,
  };
}

function installGeneric(dryRun) {
  const agentsDir = path.join(HOME, '.agents');
  let skillDetail = 'skipped (~/.agents not present)';
  if (fs.existsSync(agentsDir)) {
    const res = ensureSymlink(SKILL_SRC, path.join(agentsDir, 'skills', 'dada-video-review'), dryRun);
    skillDetail = `~/.agents/skills/dada-video-review (${res.action})`;
  }
  return { client: 'generic', status: 'ready', detail: skillDetail };
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const majorNode = Number(process.versions.node.split('.')[0]);
  if (!Number.isFinite(majorNode) || majorNode < 18) {
    throw new Error(`Node.js >= 18 required (found ${process.versions.node}).`);
  }

  const defaultDataDir = fs.existsSync(path.join(HOME, '.gemini', 'config'))
    ? path.join(HOME, '.gemini', 'antigravity', 'plugin_data', 'dada-video-review')
    : path.join(HOME, '.dada-video-review');
  const dataDir = path.resolve(opts.dataDir || process.env.DADA_REVIEW_DATA_DIR || defaultDataDir);
  const clients = detectClients(opts.clients);

  console.log('=== DADA Video Review Installer ===');
  console.log(`Repo:     ${REPO_ROOT}`);
  console.log(`Node:     ${NODE_BIN} (${process.versions.node})`);
  console.log(`Data Dir: ${dataDir}`);
  console.log(`Clients:  ${clients.join(', ')}`);
  if (opts.dryRun) console.log(`Mode:     DRY RUN (no files will be modified)`);
  console.log('');

  if (!opts.skipBuild) {
    runBuild(opts.dryRun);
  }
  if (!opts.dryRun) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const results = [];
  for (const c of clients) {
    if (c === 'antigravity') results.push(installAntigravity(opts.dryRun));
    else if (c === 'claude') results.push(installClaude(dataDir, opts.dryRun));
    else if (c === 'codex') results.push(installCodex(dataDir, opts.dryRun));
    else if (c === 'workbuddy') results.push(installWorkBuddy(dataDir, opts.dryRun));
    else if (c === 'generic') results.push(installGeneric(opts.dryRun));
  }

  console.log('\n--- Summary ---');
  for (const r of results) {
    console.log(`• ${r.client}: ${r.status} — ${r.detail}`);
  }

  console.log('\n--- Standalone CLI ---');
  console.log(`  "${path.join(REPO_ROOT, 'bin', 'dada-video-review')}" /path/to/video.mp4`);

  const genericSnippet = {
    mcpServers: {
      dada_video_review: {
        command: NODE_BIN,
        args: [SERVER_PATH, '--client', 'standalone', '--data-dir', dataDir],
      },
    },
  };
  console.log('\n--- Generic MCP Config (Cursor / Windsurf / Cline / OpenCode / Any Agent) ---');
  console.log(JSON.stringify(genericSnippet, null, 2));

  console.log('\nOptional env vars:');
  console.log('  DADA_REVIEW_SCAN_ROOTS="/dir1:/dir2"   # extra folders scanned for recent exports');
  console.log('  DADA_REVIEW_DATA_DIR="/custom/dir"     # override shared session/snapshot directory');
  console.log('\nDone! Restart your AI client(s) so newly registered MCP servers load.');
}

try {
  main();
} catch (err) {
  console.error(`\n[ERROR] ${err?.message || err}`);
  process.exit(1);
}
