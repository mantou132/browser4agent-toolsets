---
name: google-flow
description: >-
  Automate single-shot and production-grade multi-shot video/image workflows on Google Flow
  (Veo, Omni, Nano Banana / Imagen) using Browser for AI Agent — covering Asset Bible
  creation (character turnaround sheets cropped to single-angle refs, empty scene masters),
  director-approved storyboard keyframes, Frames vs. Ingredients routing, selective
  last-frame chaining, keepAlive generation waiting, continuous voiceover, and local ffmpeg
  assembly.
metadata:
  toolsets: Google Flow Tools
---

# Google Flow Workflow

## Prerequisites

1. Verify `Google Flow Tools` is available on the open `https://flow.google.com/project/*` tab by calling `read_tab` with `tools_only: true`.
2. If missing, subscribe once and re-check `read_tab` (`tools_only: true`):

   ```bash
   browser4agent --subscribe-toolset "Google Flow Tools"
   ```

## Credit Safety

- Default `count` to `1` unless the user explicitly requests multiple takes or variations.
- For single shots without prior approval, stop after `draft_prompt` and report the settings, credit estimate, and prompt so the user can click **Start generation**.
- Only call `start_generation` automatically when the user has explicitly approved spending credits for the shot or batch. For multi-shot productions, confirm the shot plan, estimated credits, and visual keyframes **before** running video renders.

## Single-Shot Workflow

1. **Inspect current state** — Call `get_project_state` to check active settings, existing media count, and `inProgress` jobs.
2. **Configure generation** — Call `configure_generation` (`mode`: `Video` or `Image`, `subMode`: `Frames` or `Ingredients`, `model`, `aspectRatio`, `resolution`, `count: 1`).
3. **Upload & attach references (if needed)** —
   - Encode local image bytes to raw Base64 (without any `data:` prefix) and call `upload_reference_image`.
   - Call `attach_reference` with exact `filename` and `slot` (`Start`, `End`, or `Ingredient`). Pass `clearExisting: true` when replacing previous attachments.
4. **Draft & generate** — Call `draft_prompt` and verify `readyToGenerate: true`. If authorized to spend credits, call `start_generation({ waitMs: 300000 })`; otherwise let the user click **Start generation** and wait with `wait_for_generation({ waitMs: 300000 })`.
5. **Collect outputs** — Use `newVideoUrls` from the wait result (or call `get_media_urls`) to download the signed media CDN URLs locally.

## Multi-Shot Commercial & Narrative Video Workflow

Follow an **80% automated execution / 20% human director review** pipeline. Avoid blind unattended end-to-end chaining across many shots — error accumulation and per-shot audio breaks degrade quality quickly.

### 1. Script, Shot List & Continuous Audio Plan

- Break the target runtime (e.g. 45–60s) into 6–10 shots of 6–8s each with a locked visual bible (lighting, lens, color grade, camera motion, pacing).
- Plan **one continuous voiceover + BGM track** for the entire video. Never stitch separate per-shot AI voiceovers — voice timbre and cadence will jump at every cut. Reserve Veo native audio for **ambient sound and SFX** only.
- Confirm the shot list and estimated credits with the user before generating.

### 2. Build the Asset Bible First (Lock Identity & Scenes)

Generate master references first (inside Flow with `mode: Image`, or in batch via `gemini-task`):

- **Character turnaround → single-angle crops**: Generate a neutral-lighting 3-view turnaround sheet (front, side, back) to lock character design, then **crop it into clean single-angle images** (e.g. front portrait + 3/4 view) before uploading to Flow. **Never feed a multi-panel 3-view collage directly into video generation** — it can trigger split-screen or duplicate-character artifacts.
- **Empty scene masters**: Generate 1 clean, person-free establishing image per recurring location to lock room layout, lighting temperature, and color palette.
- **Keep real UI & legible text out of AI video**: Do not ask video models to render readable app screens, terminal text, or small UI elements. Keep screens ambient or neutral in AI renders and composite real screen recordings or crisp vector overlays during post-production.

### 3. Generate & Approve Storyboard Keyframes (Review Gate 1)

- Generate 1 high-resolution storyboard keyframe per shot using the locked character and scene masters.
- **Pause for user approval** on the Asset Bible and keyframes before spending video credits. Fixing composition or character drift at the image stage is fast and cheap.

### 4. Generate Video Shots with Smart Routing (Review Gate 2)

Choose the right reference strategy per cut instead of chaining every shot blindly:

- **Standard cuts (default)**: Attach the shot's approved high-res storyboard keyframe as `Start` (and optional `End`) in `subMode: Frames`, or attach clean cropped character/product/scene masters via `subMode: Ingredients`. Anchoring each cut to an approved crisp keyframe eliminates blur and identity drift across the spot.
- **Continuous single-take motion only (selective chaining)**: Extract the previous clip's last frame only when two adjacent shots require uninterrupted motion across a cut, and **limit consecutive last-frame chains to 1–2 hops** so artifacts do not compound:

  ```bash
  ffmpeg -y -sseof -0.1 -i shot_01.mp4 -frames:v 1 -q:v 2 shot_01_end.jpg
  ```

  Upload `shot_{N-1}_end.jpg` via `upload_reference_image` and attach it with `attach_reference({ filename: 'shot_01_end.jpg', slot: 'Start', clearExisting: true })` (optionally pairing with an approved `End` keyframe).
- **Review & re-roll**: Run `start_generation({ waitMs: 300000 })` (single call renewed via `keepAlive()`), download `shot_XX.mp4` from `newVideoUrls`, and let the user approve or re-roll any shot with physics/motion glitches (unless the user explicitly requested an unattended batch).

### 5. Local Assembly & Finishing (`ffmpeg` / NLE)

- Trim ~0.3–0.5s of static ramp-up or settle frames from clip heads/tails for tight commercial pacing rather than raw concatenation.
- Layer the **single continuous voiceover** and ducked BGM over Veo's ambient SFX track.
- Composite real UI screen recordings, crisp subtitles, and clean vector end-card/logo overlays, then deliver the final MP4 (or hand off trimmed clips and audio stems if the user wants a final color-grade/pacing pass in an NLE).
