# ENTOVIA AI website

**Live: https://entovia.site** · demo: https://entovia.site/demo.html

Static website for the ENTOVIA AI Final Year Project (COMSATS University Islamabad, Lahore).
`index.html` describes the project and its measured results; `demo.html` runs the four models in the browser
with ONNX Runtime Web. No server code: any static host works (Hostinger, GitHub Pages, Netlify).

| Folder | Contents |
|---|---|
| `assets/` | CSS, the demo script, icon and preview image |
| `models/` | ONNX models: genus classifier (20.7 MB), mosquito detector (13.0 MB), breeding-site detector (12.8 MB), wingbeat CNN (5.1 MB) |
| `vendor/ort/` | ONNX Runtime Web 1.17.3 (MIT), served locally so the demo needs no CDN |
| `samples/` | Test-split photos and recordings with credits in `samples.json` |

## Run locally

Opening the file directly does not work (browsers block model loading from `file://`). From this folder:

    python -m http.server 8000

then open http://localhost:8000.

## Deploy on Hostinger

hPanel → Websites → Manage → Advanced → GIT: add this repository, branch `main`, install path empty (deploys to
`public_html`). Click Deploy after each push. `.htaccess` sets the WebAssembly type and caching.
Without Git: upload the folder's contents to `public_html` with the File Manager.

The site is live at https://entovia.site (domain bought on Hostinger and linked to this repository).

**Turn off Hostinger CDN image optimisation** (hPanel → Websites → Manage → Performance → CDN → Image optimization off,
then Flush cache). Left on, the CDN recompresses every sample JPG (count_mf_004.jpg: 36,147 → 29,460 bytes), so the
demo's answers drift from the Python pipeline (that photo: 7 boxes instead of 8). Models and WAVs are not touched.
Check: in the browser console on the live site, `(await (await fetch('samples/count_mf_004.jpg',{cache:'no-store'})).arrayBuffer()).byteLength`
must print 36147.

Browsers keep sample files for 30 days (`.htaccess`), so visitors who loaded a wrong copy keep it. `demo.js` adds
`SV = "?v=2"` to every sample URL: raise it whenever sample files change, together with the `demo.js?v=` number.

## Updating

1. Edit, check locally (above), commit and push.
2. In hPanel → GIT, click Deploy.
3. If you changed `assets/css/site.css` or `assets/js/demo.js`, raise the `?v=` number where the HTML files link
   them, otherwise visitors' browsers keep the old copy.
4. Open https://entovia.site/demo.html and wait for the status pill to say "Ready".

## Licences

The detectors were trained with Ultralytics YOLOv8 (AGPL-3.0); publishing this repository openly meets its terms.
Sample photos and recordings keep their original licences (listed per file in `samples/samples.json`; several are
non-commercial). Model sources and training code live in the main project repository.
