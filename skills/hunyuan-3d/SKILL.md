---
name: hunyuan-3d
description: >-
  End-to-end 3D model creation workflow from a reference image or text description:
  generate consistent 3-view orthographic turnaround sheets via Gemini Web or ChatGPT Web
  (free, high quality, works for agents without native image generation), crop into clean
  square views, reconstruct 2M-face PBR models on Tencent Hunyuan 3D Studio, and optionally
  assemble multi-part dioramas and render 1080p 360° showcase videos locally in Blender.
metadata:
  toolsets: Hunyuan 3D Tools
---

# Hunyuan 3D Multi-View Modeling Workflow

Turn a single reference image or text description into a high-resolution (up to 2M faces, full PBR textures) 3D `.glb` asset — and optionally an assembled diorama or 1080p 360° showcase video — using free browser-based multi-view image generation + **Tencent Hunyuan 3D Studio** (`3d.hunyuan.tencent.com`).

## Prerequisites

1. Verify `Hunyuan 3D Tools` is available on `https://3d.hunyuan.tencent.com/*` via `read_tab` (`tools_only: true`).
2. If missing, subscribe once and re-check:

   ```bash
   browser4agent --subscribe-toolset "Hunyuan 3D Tools"
   ```

3. Ensure the user is signed in on `3d.hunyuan.tencent.com` (check `get_studio_state` → `loggedIn: true` and `remainingFreeCredits`). If logged out, open the login dialog and screenshot the WeChat/QQ QR code for the user to scan.

## Phase 1: Design Decisions (Clarify Before Spending Credits)

Before generating images or 3D models, confirm two choices with the user:

1. **Pose strategy**:
   - **A-Pose** (arms ~45° down, legs slightly apart): Required if the character will be rigged, animated, or imported into a game engine. Prevents limbs from fusing into the torso and avoids occluding clothing details.
   - **Target Pose** (e.g., holding a prop or action stance): Best for static collectible figurines, 360° display renders, or 3D printing — preserves natural cloth folds and hand-to-prop contact without manual posing later.
2. **Multi-part separation (dioramas / props)**:
   - For a character + themed pedestal/base (or complex straight props), generate the **character** and **pedestal** as **separate 2M-face jobs** and assemble them in Blender. Each part keeps full 2M polygon budget and crisp textures, and contact height can be adjusted cleanly.

## Phase 2: Generate a 3-View Turnaround Sheet (Prefer Gemini Web / ChatGPT Web)

**Always prefer Gemini Web (`https://gemini.google.com/app`) or ChatGPT Web (`https://chatgpt.com`)** in the user's logged-in browser for generating the 3-view turnaround sheet rather than local/API image tools:

- **Why**: Free or included in existing web subscriptions, significantly higher multi-view geometric consistency, and works universally even when the calling agent has no built-in image generator (or a weaker one).
- **Fallback**: Only fall back to a built-in agent image generator if neither Gemini Web nor ChatGPT Web is signed in.

### Turnaround Sheet Prompt Template

Upload the user's reference image (if provided) into Gemini Web or ChatGPT Web and request **one 16:9 orthographic 3-view sheet** with strictly 3 equal vertical panels side-by-side:

- **Left panel**: Front view
- **Middle panel**: Left-side profile view (subject facing **left**)
- **Right panel**: Back view

Include these strict constraints in the prompt:
1. Keep identical proportions, pose, clothing, and prop tilt/height across all 3 views.
2. Use a uniform flat light-gray studio background (`#E5E5E5`), soft even lighting, **no cast shadows on the background, no text, no labels, no dividing lines**.
3. For standalone pedestals/bases: request a chunky, solid, flat-bottomed, 3D-print-friendly structure with a flat central standing area and **no character** on it, viewed at ~15° above horizontal consistently across all 3 views.

### Visual Gate & Crop into 3 Square PNGs

1. Download the generated 16:9 turnaround sheet and **visually inspect it** before spending Hunyuan 3D credits. Verify that front, left-side, and back views agree on silhouette, height, and prop angles. Re-roll if any view drifts.
2. Split and pad into 3 clean `1024×1024` square PNGs (`front.png`, `left.png`, `back.png`) with matching background fill using `ffmpeg`:

   ```bash
   # Example for a 2720x1530 16:9 sheet (adjust crop widths to avoid clipping wide ears/props)
   ffmpeg -y -i sheet.png -vf "crop=906:1530:0:0,pad=1580:1580:(ow-iw)/2:(oh-ih)/2:color=#E5E5E5,scale=1024:1024" -frames:v 1 front.png
   ffmpeg -y -i sheet.png -vf "crop=906:1530:907:0,pad=1580:1580:(ow-iw)/2:(oh-ih)/2:color=#E5E5E5,scale=1024:1024" -frames:v 1 left.png
   ffmpeg -y -i sheet.png -vf "crop=906:1530:1814:0,pad=1580:1580:(ow-iw)/2:(oh-ih)/2:color=#E5E5E5,scale=1024:1024" -frames:v 1 back.png
   ```

## Phase 3: Reconstruct 3D Models on Tencent Hunyuan 3D Studio

1. **Inspect & open workspace**:
   - Call `get_studio_state` to check `loggedIn` and `remainingFreeCredits`.
   - Call `open_workspace({ workspace: "high" })` if on the homepage.
2. **Configure generation**:
   - Call `configure_generation({ inputMode: "image", viewMode: "multiview", model: "V3.6", faceCount: "2M", texture: true })`.
   - Use `V3.6 flash` only for quick drafts; use `V3.6` + `2M` + `texture: true` for final quality.
3. **Upload the 3 cropped views**:
   - Call `open_multiview_uploader()` to open the `添加多视图` modal and confirm the ordered `input[type="file"]` slots (`0` = Front `上传正图`, `1` = Back `上传背图`, `2` = Left `上传左图` facing left).
   - Attach the 3 local PNGs via CDP `DOM.getDocument` → `DOM.querySelectorAll("input[type=\"file\"]")` → `DOM.setFileInputFiles` on slots `0`, `1`, and `2`, then call `debugger_detach`.
4. **Credit safety & submission**:
   - Confirm before spending credits (unless the user already approved the run). Multiple jobs (e.g., character + pedestal) can be queued concurrently on Hunyuan 3D Studio.
   - Typical `V3.6` 2M + PBR generation takes ~4–6 minutes. Wait with a timer rather than tight-loop polling.
5. **Download the `.glb` asset**:
   - Once `get_generated_models()` reports `generating: false` and returns `latestGlbUrl` (select each completed asset card in the right-hand `资产` panel to populate its URL if multiple jobs ran), download the `.glb` directly with `curl -L -o model.glb "<latestGlbUrl>"`.
   - Optional studio follow-ups: Hunyuan 3D Studio also offers `split` (`组件拆分`), `low` (`低模拓扑`), `uv` (`UV展开`), and `texture` (`纹理绘制`) via `open_workspace`.

## Phase 4: Local Blender Assembly & 360° Showcase Video (Optional)

When the user wants a preview, diorama assembly, or showcase video:

1. **Normalize & assemble in Blender**:
   - Import `.glb` files with `bpy.ops.import_scene.gltf`, preserving embedded PBR materials.
   - If assembling a character onto a pedestal, sample vertex heights in the central radius of the pedestal (`r < 0.25 * diameter`, ~92nd percentile Z) to find the exact flat standing surface (ignoring taller rim props like lanterns), then seat the character's boots ~1 cm into that surface so there is zero floating gap and clean 3D-print contact.
2. **Verify framing first**:
   - Render a 4-view verification grid (Front, 3/4, Side, Back) and a single 16:9 test frame before rendering a full turntable to ensure neither the top of the model nor the bottom of the base is clipped.
3. **Render 1080p 360° turntable**:
   - For 2M–4M face scenes, use **Blender EEVEE** (`BLENDER_EEVEE` + `use_raytracing = True`, 16–32 samples, `AgX - Punchy`) for fast GPU rendering (~2s/frame vs. ~13s/frame in Cycles).
   - Encode 90 frames into a seamless 24fps H.264 MP4:

     ```bash
     ffmpeg -y -framerate 24 -i frames/frame_%04d.png -c:v libx264 -pix_fmt yuv420p -crf 17 -movflags +faststart showcase_360.mp4
     ```
