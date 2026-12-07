# PDF Forge

A privacy-first, browser-based PDF utility. Files are processed locally in your browser and are never uploaded to a server.

## Included tools

- Merge PDFs
- Split or extract selected pages
- Reorder, rotate, and delete pages
- Convert PDF pages to PNG images
- Convert JPG, PNG, and WebP images to PDF
- Reduce PDF metadata and optimize object streams
- OCR an image or the first PDF page with Tesseract.js
- Add a local signed stamp to the final PDF page

## Run locally

Double-click `Start-PDF-Forge.bat` on Windows, or run:

```bash
npm install
npm run dev
```

Open the local address printed by Vite. Create an optimized build with:

```bash
npm run build
npm run preview
```

## GitHub Pages

The app is published through `.github/workflows/deploy.yml` whenever changes are pushed to `main`.

## Privacy

The app has no backend and makes no file upload requests. PDF rendering, OCR, and document generation use libraries running in the browser. Closing or refreshing the page removes the in-memory file state.
