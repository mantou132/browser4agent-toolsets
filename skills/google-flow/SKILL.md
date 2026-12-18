---
name: google-flow
description: >-
  Automate single-shot and multi-shot video/image generation workflows on Google Flow
  (Veo, Omni, Imagen) using Browser for AI Agent — including 1-minute seamless commercial
  ads via Ingredients (product/character locking), Frames (Start/End last-frame chaining),
  keepAlive generation waiting, and local ffmpeg assembly.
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

- Default `count` to `1` unless the user explicitly asks for multiple variations.
- For single shots without prior approval, stop after `draft_prompt` and report the settings, credit estimate, and prompt so the user can click **Start generation**.
- Only call `start_generation` automatically when the user has explicitly approved spending credits for the shot or full multi-shot batch (confirm total shot count and estimated credits up front for long commercials).

## Single-Shot Workflow

1. **Inspect current state** — Call `get_project_state` to check active settings, existing media count, and `inProgress` jobs.
2. **Configure generation** — Call `configure_generation` (`mode`: `Video` or `Image`, `subMode`: `Frames` or `Ingredients`, `model`, `aspectRatio`, `resolution`, `count: 1`).
3. **Upload & attach references (if needed)** —
   - Encode local image bytes to raw Base64 (without any `data:` prefix) and call `upload_reference_image`.
   - Call `attach_reference` with exact `filename` and `slot` (`Start`, `End`, or `Ingredient`). Pass `clearExisting: true` when replacing previous attachments.
4. **Draft & generate** — Call `draft_prompt` and verify `readyToGenerate: true`. If authorized to spend credits, call `start_generation({ waitMs: 300000 })`; otherwise let the user click **Start generation** and wait with `wait_for_generation({ waitMs: 300000 })`.
5. **Collect outputs** — Use `newVideoUrls` from the wait result (or call `get_media_urls`) to download the signed video CDN URLs locally.

## Multi-Shot Seamless Commercial Ad Workflow (e.g. 60s Spot)

Use this pipeline when producing a cohesive multi-shot commercial with consistent product/character identity and silky-smooth shot transitions:

1. **Storyboard & shot list** — Break the target runtime (e.g. 60s) into 8–10 shots of 6–8s each. Lock a consistent visual bible across every prompt (lighting, lens, color grade, camera motion, pacing) and confirm the shot plan + estimated credits with the user before running.
2. **Prepare hero assets & keyframes** — Gather brand/product/character reference images (or batch-generate consistent keyframes first with `gemini-task`).
3. **Run the shot-by-shot chaining loop**:
   - **Shot 1 (establish product/hero)**: Use `Ingredients` when locking a product/character, or `Frames` (`Start` + optional `End`) when starting from a designed keyframe. Draft prompt, run `start_generation({ waitMs: 300000 })` (single call renewed via `keepAlive()`), and download the clip as `shot_01.mp4`.
   - **Extract the exact last frame locally** for seamless continuity:

     ```bash
     ffmpeg -y -sseof -0.1 -i shot_01.mp4 -frames:v 1 -q:v 2 shot_01_end.jpg
     ```

   - **Shot N (seamless continuation)**: Ensure `subMode` is `Frames`, upload `shot_{N-1}_end.jpg` via `upload_reference_image`, attach it with `attach_reference({ filename: 'shot_01_end.jpg', slot: 'Start', clearExisting: true })` (optionally attach a target `End` keyframe for controlled transitions), draft a prompt continuing the exact motion/lighting from that frame, generate & wait, then download `shot_N.mp4`.
4. **Assemble the final commercial locally** — Concatenate all shots with `ffmpeg` (trim 1–2 duplicate boundary frames if needed for zero stutter), layer BGM, SFX, voiceover, and end-card typography/logo, and deliver the final MP4.
