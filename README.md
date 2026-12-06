# ENTOVIA AI website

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

## Licences

The detectors were trained with Ultralytics YOLOv8 (AGPL-3.0); publishing this repository openly meets its terms.
Sample photos and recordings keep their original licences (listed per file in `samples/samples.json`; several are
non-commercial). Model sources and training code live in the main project repository.
