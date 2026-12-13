# ENTOVIA AI website

**Live: https://entovia.site** · demo: https://entovia.site/demo.html

Static website for the ENTOVIA AI Final Year Project (COMSATS University Islamabad, Lahore).
`index.html` describes the project and its measured results; `demo.html` runs the four models in the browser
with ONNX Runtime Web. No server code: any static host works (Hostinger, GitHub Pages, Netlify).

| Folder | Contents |
|---|---|
| `assets/css/site.css` | How both pages look; the colours are at the top, one list for light mode and one for dark |
| `assets/js/theme.js` | The light/dark button; `DEFAULT_THEME` is the mode a new visitor sees |
| `assets/img/` | The three mosquito drawings |
| `assets/js/settings.js` | Names, limits and colours of the demo |
| `assets/js/results.js` | The text, tables and boxes of every answer |
| `assets/js/camera.js` | Opens the camera and takes the photo |
| `assets/js/microphone.js` | Opens the microphone and records a sound |
| `assets/js/fusion.js` | The Fusion tab: one answer from a photo and a sound |
| `assets/js/demo.js` | Connects buttons, samples and uploads to the models (start reading here) |
| `assets/js/models.js`, `image.js`, `sound.js` | Download the models; the photo steps; the sound steps |
| `models/` | ONNX models: genus classifier (20.7 MB), mosquito detector (13.0 MB), breeding-site detector (12.8 MB), wingbeat CNN (5.1 MB) |
| `vendor/ort/` | ONNX Runtime Web 1.17.3 (MIT), served locally so the demo needs no CDN |
| `samples/` | Test-split photos and recordings with credits in `samples.json` |

## Run locally

Opening the file directly does not work (browsers block model loading from `file://`). From this folder:

    python -m http.server 8000

then open http://localhost:8000.

## Deploy on Hostinger

hPanel → Websites → Manage → Advanced → GIT: add this repository, branch `main`, install path empty (deploys to
`public_html`). `.htaccess` sets the WebAssembly type and caching.
Without Git: upload the folder's contents to `public_html` with the File Manager.

The site is live at https://entovia.site (domain bought on Hostinger and linked to this repository).

**Turn off Hostinger CDN image optimisation** (hPanel → Websites → Manage → Performance → CDN → Image optimization off,
then Flush cache). Left on, the CDN recompresses every sample JPG (count_mf_004.jpg: 36,147 → 29,460 bytes), so the
demo's answers drift from the Python pipeline (that photo: 7 boxes instead of 8). Models and WAVs are not touched.
Check: in the browser console on the live site, `(await (await fetch('samples/count_mf_004.jpg',{cache:'no-store'})).arrayBuffer()).byteLength`
must print 36147.

Browsers keep sample files for 30 days (`.htaccess`), so visitors who loaded a wrong copy keep it. `SAMPLE_VERSION` in
`settings.js` adds `?v=2` to every sample URL: raise it whenever a sample file changes.

## Camera and microphone

"Open camera" and "Open microphone" need `https://` or `http://localhost` (a browser rule) and the visitor's permission. The photo or recording goes to the
same function as an uploaded file and is not sent anywhere. The browser's noise suppression is switched off for recordings,
because it is made for speech and can remove a mosquito's hum.

## Updating

1. Edit, then check locally (above).
2. `git add -A`, `git commit -m "what changed"`, `git push`.
3. The site updates by itself (auto-deployment is on: 12 seconds when tested on 13 December 2026). If it ever does not, click Deploy in hPanel → Websites → Dashboard → Advanced → Git.
4. Open https://entovia.site/demo.html, press Ctrl+F5 and wait for "Ready".

`.htaccess` tells browsers to ask for the newest HTML, CSS and JS every time. If an old CSS or JS file still shows up,
raise its `?v=` number in both HTML files. To undo a pushed change: `git revert --no-edit HEAD`, then `git push`.

## Licences

The detectors were trained with Ultralytics YOLOv8 (AGPL-3.0); publishing this repository openly meets its terms.
Sample photos and recordings keep their original licences (listed per file in `samples/samples.json`; several are
non-commercial). Model sources and training code live in the main project repository.
