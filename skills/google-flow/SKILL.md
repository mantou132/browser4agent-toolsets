---
name: google-flow
description: >-
  Automate video and image generation workflows on Google Flow (Veo, Omni, Imagen)
  using Browser for AI Agent. Use when the user wants to inspect a Flow project,
  configure model, aspect ratio, or Frames/Ingredients sub-mode, upload and attach
  reference images, draft prompts, or extract generated video URLs.
metadata:
  toolsets: Google Flow Tools
---

# Google Flow Workflow

## Prerequisites

1. Verify `Google Flow Tools` is available on the open `https://flow.google.com/project/*` tab by calling `read_tab` with `tools_only: true`.
2. If the tools are missing, subscribe to the matching toolset once:

   ```bash
   browser4agent --subscribe-toolset "Google Flow Tools"
   ```

   Then re-run `read_tab` (`tools_only: true`) to confirm the `toolsetId`.

## Standard Workflow

1. **Inspect current state** — Call `get_project_state` to check active settings, existing media count, and whether any jobs are still rendering (`inProgress`).
2. **Configure generation** — Call `configure_generation` to switch off Flow Agent (direct mode) and set `mode` (`Video` or `Image`), `subMode` (`Frames` for Start/End frame chaining, or `Ingredients` for character/object reference locking), `model`, `aspectRatio`, `resolution`, and `count`. Default `count` to `1` unless the user asks for multiple variations to minimize credit usage.
3. **Upload & attach references (if needed)** —
   - Encode local image bytes to raw Base64 (without a `data:` URL prefix) and call `upload_reference_image`.
   - Call `attach_reference` with the exact `filename` and target `slot` (`Start`, `End`, or `Ingredient`). Pass `clearExisting: true` when replacing previous attachments.
4. **Draft prompt** — Call `draft_prompt` to populate the prompt box and verify `readyToGenerate: true`.
5. **Stop before spending credits** — Do not click **Start generation** automatically; report the active settings, credit estimate, and drafted prompt for the user to review and trigger.
6. **Collect outputs** — After generation finishes, call `get_media_urls` to retrieve direct signed video URLs.
