---
name: dada-video-review
description: >-
  Open rendered videos, motion-graphics drafts, or side-by-side reference comparisons
  in DADA Video Review (Antigravity right split pane OR live local Web Studio browser tab
  for Codex, WorkBuddy, and Claude Code) for frame-accurate playback, D-key bounding-box
  annotations, sound-only pass notes, and AI revision handoff.
---

# DADA Video Review（跨客户端可视化审片）

Supports **all 4 AI clients** sharing the same persistent sessions & annotated PNG snapshots (`~/.dada-video-review`, or `~/.gemini/antigravity/plugin_data/dada-video-review` on Antigravity):
- **Antigravity** (`dada-video-review_review`): opens natively inside the **right split pane** (`aux_pane`).
- **Codex** (`dada_video_review`), **WorkBuddy** (`dada_video_review`), **Claude Code** (`dada_video_review`): opens or live-updates (via SSE) the **local Web Studio browser tab** with the exact same UI, frame-accurate scrubbing, D-key red-box annotations, sound-only pass mode, and adaptive layout.

## 1. Open or Push a Video for Review
Whenever you finish rendering a preview clip, motion-graphics test, side-by-side reference comparison, or final cut for the user to inspect, call `open_video_review`:
- `videoPath` (**required** when presenting a specific video): exact absolute local path to the `.mp4` / `.mov` / `.webm` / `.m4v` file. Never pass `{}` when presenting an episode.
- `title`: concise human-readable label (e.g., `"Ch03 v2 审片版"`).
- `episodeId`: episode slug (groups v1→vFinal review logs for post-mortem summaries).
- `compareVideoPath` & `compareTitle`: **omit by default** (keep clean single-screen review); ONLY pass when the user explicitly requests side-by-side comparison of two videos.

> **Do NOT auto-open intermediate artifacts** (`seg*`, `clip*`, `part1_*`, `part2_*`, `final_segments/`, `subclips*`, `clips_*`, `*_nocap*`, `*_silent*`, `*_matte.webm`, `*_alpha.webm`, `/scratch/`, or `/tmp/`).

## 2. Read & Apply Review Feedback
- In **Antigravity**, the user clicks **🚀 发送到对话返修** to send the structured notes + annotated PNG paths directly to chat.
- In **Codex / WorkBuddy / Claude Code**, the user clicks **🚀 提交审片意见（复制并交回 AI）** — this writes the packet to the shared inbox AND copies it to the clipboard. If the user says `"按审片意见改"` without pasting, call **`get_review_feedback`** (optionally filtered by `videoPath` or `episodeId`) to fetch the full notes and annotated PNG paths directly.
- Immediately **view every annotated frame PNG** path listed in the feedback so you see the exact red box with your own eyes.
- Strictly obey the 4 revision guardrails:
  1. **只改提到的地方**：未提及的画面、口播、时间轴和声音保持 100% 不变。
  2. **体感卡点先出 2 套方案**：对标为 `[体感卡点]` 或存在歧义的意见，先给 2 套具体改法确认后再动手。
  3. **版本号递增不覆盖**：导出新版本（如 `v2 → v3`）并再次调用 `open_video_review` 刷新审片视图。
  4. **逐条汇报回执**：说明每条意见改了什么、精确时间码及任何未完成项。

## 3. Post-Mortem Review Distillation
After an episode is approved, call `list_review_notes` to aggregate all v1→vFinal revision comments and distill recurring editing preferences into your project `AGENTS.md` / `CLAUDE.md` (separating long-term habits from one-off creative recipes) for user approval.
