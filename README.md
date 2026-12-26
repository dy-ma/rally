<img src="assets/icon.svg" width="48" alt="">

# Rally

A table tennis telestrator for talking through a rally. Open the server version to paste YouTube links. Local files, photos and lesson recording also work in the standalone HTML file.

## Open a YouTube video

With Rally running, paste a video link anywhere on the player or into the YouTube field under **Open video**. Playback starts paused at the shared timestamp. You can seek across the full match, slow down a shot, draw and record a lesson. No browser extension or download utility is needed on the viewer’s device.

Rally sends the link to its server, which resolves the video ID with yt-dlp. The browser requests sections of the MP4 as needed. The server holds temporary stream information in memory and never stores a copy of the match. Local files, drawings, microphone audio and recorded lessons stay in the browser.

Safari and other WebKit browsers prefer a progressive MP4 for reliable seeking. This may limit YouTube playback to 360p. Other browsers prefer H.264 up to 720p, which is usually silent. Narration still works. Use public, on-demand videos you have permission to use. Live, private, region-restricted and sign-in-only videos may not work. If a session expires, paste the link again. YouTube availability varies by server network and yt-dlp version.

## Run the server

For local use, install Node 24, npm and a current yt-dlp with its JavaScript support on the server machine. Run `npm ci` once and `npm start` to build the app and serve it at [http://127.0.0.1:4317](http://127.0.0.1:4317). Set `YT_DLP` to the executable path if needed. The default address is local to the server machine.

For private hosting, the Docker image includes the server dependencies. Build it on the host. Set `RALLY_PASSWORD` to a strong private password in the host environment, then run the container.

```sh
docker build -t rally:local .
docker run --rm --name rally -p 127.0.0.1:4317:4317 -e RALLY_PASSWORD rally:local
```

Put a private HTTPS reverse proxy in front of the loopback port for access from another device. Forward range requests and disable response buffering for `/media/`. Sign in as `rally` with the configured password. Use HTTPS for microphone access away from localhost. Rebuild with `--no-cache` to refresh yt-dlp.

### Trusted network previews

By default, Rally requires a password or Cloudflare Access when listening beyond loopback. To let a private ingress such as Tailscale handle sign-in, set `RALLY_AUTH_DISABLED=true` on the preview container. Only the exact value `true` disables authentication and triggers a startup warning. Rally refuses to start in this mode if any of `RALLY_PASSWORD`, `RALLY_ACCESS_TEAM` or `RALLY_ACCESS_AUD` are also set.

Anyone who can reach the server directly, including other pods that can reach the Service or pod IP, can use the app, YouTube API and media streams without signing in. Use this mode only if you trust those clients. Keep the flag unset in production.

## On iPad

Open the hosted Rally page in Safari over HTTPS so you can use the microphone. Tap **Open video** to pick a clip from Photos or Files, or touch and hold the YouTube field and choose **Paste**. Keep Rally visible and the screen awake during recording. After you stop, use **Share** when available or **Download** to save the video before leaving the page.

## Coach a rally

1. Try the sample or choose **Open video**. You can also drop a video onto the page. An H.264 MP4 works well.
2. Press **Space** to play or pause. Use the speed menu for slow motion and the arrow keys to step through the shot.
3. Drag to draw while the video plays, or tap to pause first. Trace an arc with the arrow tool to show the ball’s path.
4. The drawings stay fixed over the whole video, including slow motion, rewinds and loops. Use **Hide** or **Show** (H) to compare, or **Clear** to remove all marks. You can undo a clear. Tap a timeline diamond to jump to the moment a mark was drawn.
5. Choose **More (…) → Save frame** to download the annotated picture as a PNG. Drawings stay in memory until you replace the clip or close the page.

## Offline version

Open `dist/Rally.html` in Chrome for local coaching without the server. It includes the sample and drawing tools. Direct link imports require the server. The standalone version can capture a shared tab or a still frame with the browser’s permission.

Rally processes files on the device. Browsers differ in codec support. Frame stepping starts at 1/30 second for new clips, then estimates the interval from playback when the browser reports individual frames. Steps may be approximate for variable frame rates.

## Record a lesson

1. Cue up the first shot and choose **Record**. Leave **Record my voice** checked for narration. Choose **Start recording** and allow microphone access when prompted.
2. Explain the technique as you draw, clear, rewind and play at any speed. The red timer keeps running even on a paused frame. The mic button mutes or restores your voice. Keep Rally visible while recording.
3. Press **Stop** to review the lesson. **Download** saves the video to your device. **Share** opens the device share menu when it supports the file. Choose **More (…) → Review recordings** to reopen a previous lesson.

The recording contains the picture, visible marks and optional narration. The original audio is muted during recording and the controls stay out of the exported video. Rally prefers MP4 and falls back to WebM depending on the browser. Clips are held in memory for this session. Download them before closing or reloading the page. Nothing is uploaded automatically.

## Development

Run `npm run dev` to use Vite with the same YouTube API, `npm test` for tests and `npm run build` for the standalone file. The production server serves `dist/index.html` and the API together. Static hosting alone cannot resolve YouTube links.

## Credits

The sample is a trimmed, resized, color-adjusted excerpt of [2 tekma finale državne ženske lige v namiznem tenisu Ravne 2015](https://www.youtube.com/watch?v=10s6aEUgdE4) by Televizija Uršlja, via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:2_tekma_finale_dr%C5%BEavne_%C5%BEenske_lige_v_namiznem_tenisu_Ravne_2015.webm), licensed under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Include this credit if sharing sample frames.

The standalone build includes the licenses for Lucide icons and the Inter typeface.

## Cloudflare Access deployment

When deploying behind Cloudflare Access, set `RALLY_ACCESS_TEAM` to the Zero Trust team slug and `RALLY_ACCESS_AUD` to the application audience. Leave `RALLY_PASSWORD` unset. The server verifies the signed Access assertion on each request, including the video stream. Keep the tunnel route restricted to that same audience. Use one replica because active YouTube streams live in memory.

The container workflow tests and publishes a multi-architecture image to `ghcr.io/dy-ma/rally`, tagged with the Git commit. Roll out a tested revision by updating the image reference in the homelab Flux configuration. The public image needs no registry credentials. Keep Access settings in encrypted Kubernetes Secrets.

## Preview builds

On an owner-authored PR from a branch in this repository targeting main,
select **Labels → preview**. GitHub Actions builds and tests the PR head for
both architectures and publishes `ghcr.io/dy-ma/rally:preview-<number>-<head-sha>`.
New pushes rebuild while the label stays on. Pull requests from forks and
unlabeled PRs skip the container build.

The homelab watches open labeled PRs and the corresponding published images.
Remove the label or close the PR to withdraw the preview. An hourly workflow
removes the label after 48 hours without PR activity. This leaves the images
in GHCR. A green build confirms publication only. Check readiness in Flux.
