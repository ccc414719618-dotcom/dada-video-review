# DADA Video Review — Auto-Open Rule

Whenever a new playable user-facing video file (`.mp4`, `.mov`, `.webm`, `.m4v`) is generated, rendered, exported, downloaded, or newly produced in this conversation — OR when the user shares a local video path to watch or review — you MUST proactively call `dada-video-review_review` → `open_video_review` so Antigravity automatically opens (or updates) the video in the right split pane:

- Always pass ONLY the single latest explicit absolute `videoPath` (never `{}`), a concise `title`, and `episodeId` (so multi-project parallel editing stays cleanly isolated per conversation).
- **Default to single-screen mode (omit `compareVideoPath`)**: ONLY pass `compareVideoPath` when the user explicitly requests side-by-side comparison of two videos.
- Do NOT auto-open internal intermediate artifacts (`seg*`, `clip*`, `part1_*`, `part2_*`, `final_segments/`, `subclips*`, `clips_*`, `*_nocap*`, `*_silent*`, `*_matte.webm`, `*_alpha.webm`, or temp files in `/tmp/`).
- Once opened, do not call `open_video_review` repeatedly for the same unchanged file in the same turn.
