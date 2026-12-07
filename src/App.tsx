import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  FileArchive,
  FileImage,
  FileText,
  Image,
  Lock,
  Menu,
  Merge,
  Minimize2,
  PenLine,
  RotateCcw,
  ShieldCheck,
  Split,
  Trash2,
  UploadCloud,
  WandSparkles,
  X,
} from 'lucide-react'
import { degrees, PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import * as pdfjsLib from 'pdfjs-dist'
import { createWorker } from 'tesseract.js'
import JSZip from 'jszip'
import './App.css'

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString()

type Tool = 'merge' | 'split' | 'organize' | 'images' | 'convert' | 'compress' | 'ocr' | 'sign'

type PageItem = {
  id: string
  pageNumber: number
  rotation: number
}

const tools = [
  { id: 'merge' as Tool, title: 'Merge PDF', description: 'Combine PDF files', icon: Merge, color: '#7c5cff' },
  { id: 'split' as Tool, title: 'Split PDF', description: 'Extract selected pages', icon: Split, color: '#ff7a59' },
  { id: 'organize' as Tool, title: 'Organize pages', description: 'Rotate, reorder, delete', icon: FileArchive, color: '#25b86b' },
  { id: 'convert' as Tool, title: 'PDF to images', description: 'Export pages as PNG', icon: FileImage, color: '#3f86ed' },
  { id: 'images' as Tool, title: 'Images to PDF', description: 'Create PDF from images', icon: Image, color: '#ef5da8' },
  { id: 'compress' as Tool, title: 'Optimize PDF', description: 'Reduce file size', icon: Minimize2, color: '#e8a317' },
  { id: 'ocr' as Tool, title: 'OCR PDF', description: 'Extract text locally', icon: WandSparkles, color: '#12a4a9' },
  { id: 'sign' as Tool, title: 'Sign PDF', description: 'Add a signature', icon: PenLine, color: '#ea4e73' },
]

function downloadBytes(bytes: Uint8Array, name: string, type = 'application/pdf') {
  const blob = new Blob([bytes as BlobPart], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function parsePageRange(value: string, count: number) {
  const pages = new Set<number>()
  value.split(',').forEach((part) => {
    const trim = part.trim()
    if (/^\d+$/.test(trim)) {
      const n = Number(trim)
      if (n >= 1 && n <= count) pages.add(n - 1)
    } else if (/^\d+-\d+$/.test(trim)) {
      const [a, b] = trim.split('-').map(Number)
      for (let n = Math.max(1, a); n <= Math.min(count, b); n++) pages.add(n - 1)
    }
  })
  return [...pages].sort((a, b) => a - b)
}

function App() {
  const [activeTool, setActiveTool] = useState<Tool>('merge')
  const [files, setFiles] = useState<File[]>([])
  const [pageItems, setPageItems] = useState<PageItem[]>([])
  const [pageRange, setPageRange] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [ocrText, setOcrText] = useState('')
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({})
  const [mobileMenu, setMobileMenu] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const active = tools.find((tool) => tool.id === activeTool)!
  const accept = activeTool === 'images'
    ? 'image/jpeg,image/png,image/webp'
    : activeTool === 'ocr'
      ? 'application/pdf,image/jpeg,image/png,image/webp'
      : 'application/pdf'

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!files.length) {
      setPageItems([])
      setThumbnails({})
      return
    }
    let cancelled = false

    const loadPages = async () => {
      if (activeTool === 'images') {
        const next: Record<string, string> = {}
        await Promise.all(files.map(async (file) => {
          next[file.name] = await new Promise<string>((resolve) => {
            const reader = new FileReader()
            reader.onload = () => resolve(String(reader.result))
            reader.readAsDataURL(file)
          })
        }))
        if (!cancelled) setThumbnails(next)
        return
      }

      const nextItems: PageItem[] = []
      const nextThumbs: Record<string, string> = {}
      for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
        const file = files[fileIndex]
        const buffer = await file.arrayBuffer()
        const pdf = await pdfjsLib.getDocument({ data: buffer }).promise
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          const id = `${fileIndex}-${pageNumber}`
          nextItems.push({ id, pageNumber, rotation: 0 })
          if (Object.keys(nextThumbs).length < 30) {
            const page = await pdf.getPage(pageNumber)
            const viewport = page.getViewport({ scale: 0.25 })
            const canvas = document.createElement('canvas')
            canvas.width = viewport.width
            canvas.height = viewport.height
            const context = canvas.getContext('2d')
            if (context) {
              await page.render({ canvas, canvasContext: context, viewport }).promise
              nextThumbs[id] = canvas.toDataURL()
            }
          }
        }
      }
      if (!cancelled) {
        setPageItems(nextItems)
        setThumbnails(nextThumbs)
      }
    }

    loadPages().catch((error) => setStatus(error instanceof Error ? error.message : 'Could not preview this file'))
    return () => { cancelled = true }
  }, [files, activeTool])

  const reset = () => {
    setFiles([])
    setPreviewUrl(null)
    setStatus('')
    setOcrText('')
  }

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return
    const valid = Array.from(incoming).filter((file) => activeTool === 'images'
      ? file.type.startsWith('image/')
      : file.type === 'application/pdf')
    setFiles((current) => activeTool === 'merge' || activeTool === 'images'
      ? [...current, ...valid]
      : valid)
  }

  const removeFile = (index: number) => setFiles((current) => current.filter((_, i) => i !== index))

  const mergePdfs = async () => {
    setBusy(true)
    setStatus('Merging PDFs locally…')
    try {
      const output = await PDFDocument.create()
      for (const file of files) {
        const source = await PDFDocument.load(await file.arrayBuffer())
        const copied = await output.copyPages(source, source.getPageIndices())
        copied.forEach((page) => output.addPage(page))
      }
      const bytes = await output.save()
      downloadBytes(bytes, 'merged-document.pdf')
      setStatus(`Merged ${files.length} PDFs successfully`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Merge failed')
    } finally { setBusy(false) }
  }

  const splitPdf = async () => {
    if (!files[0]) return
    setBusy(true)
    setStatus('Creating split PDF…')
    try {
      const source = await PDFDocument.load(await files[0].arrayBuffer())
      const selected = parsePageRange(pageRange || `1-${source.getPageCount()}`, source.getPageCount())
      const output = await PDFDocument.create()
      const copied = await output.copyPages(source, selected)
      copied.forEach((page) => output.addPage(page))
      downloadBytes(await output.save(), 'selected-pages.pdf')
      setStatus(`Extracted ${selected.length} pages`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Split failed')
    } finally { setBusy(false) }
  }

  const applyOrganize = async () => {
    if (!files[0]) return
    setBusy(true)
    setStatus('Saving organized pages…')
    try {
      const source = await PDFDocument.load(await files[0].arrayBuffer())
      const output = await PDFDocument.create()
      const itemSource = pageItems
      const fileIds = new Map<number, number>()
      for (let i = 0; i < files.length; i++) fileIds.set(i, i)

      for (const item of itemSource) {
        const [fileIndex] = item.id.split('-').map(Number)
        const pageIndex = item.pageNumber - 1
        const sourceDoc = fileIndex === 0 ? source : await PDFDocument.load(await files[fileIndex].arrayBuffer())
        const [page] = await output.copyPages(sourceDoc, [pageIndex])
        page.setRotation(degrees(item.rotation))
        output.addPage(page)
      }
      downloadBytes(await output.save(), 'organized-document.pdf')
      setStatus('Organized PDF downloaded')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Organization failed')
    } finally { setBusy(false) }
  }

  const imagesToPdf = async () => {
    setBusy(true)
    setStatus('Creating PDF…')
    try {
      const output = await PDFDocument.create()
      for (const file of files) {
        const bytes = await file.arrayBuffer()
        const image = file.type === 'image/png'
          ? await output.embedPng(bytes)
          : await output.embedJpg(bytes)
        const page = output.addPage([image.width, image.height])
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
      }
      downloadBytes(await output.save(), 'images-document.pdf')
      setStatus('Images converted successfully')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Conversion failed')
    } finally { setBusy(false) }
  }

  const pdfToImages = async () => {
    if (!files[0]) return
    setBusy(true)
    setStatus('Rendering pages…')
    try {
      const buffer = await files[0].arrayBuffer()
      const pdf = await pdfjsLib.getDocument({ data: buffer }).promise
      const zip = new JSZip()
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n)
        const viewport = page.getViewport({ scale: 1.5 })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        const context = canvas.getContext('2d')
        if (!context) continue
        await page.render({ canvas, canvasContext: context, viewport }).promise
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((result) => resolve(result!), 'image/png'))
        zip.file(`page-${n}.png`, blob)
      }
      const zipBytes = await zip.generateAsync({ type: 'uint8array' })
      downloadBytes(zipBytes, 'pdf-pages.zip', 'application/zip')
      setStatus(`Exported ${pdf.numPages} PNG pages`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Export failed')
    } finally { setBusy(false) }
  }

  const optimizePdf = async () => {
    if (!files[0]) return
    setBusy(true)
    setStatus('Optimizing PDF structure…')
    try {
      const source = await PDFDocument.load(await files[0].arrayBuffer(), { updateMetadata: false })
      source.setTitle('')
      source.setAuthor('')
      source.setSubject('')
      source.setKeywords([])
      const bytes = await source.save({ useObjectStreams: true, addDefaultPage: false })
      downloadBytes(bytes, 'optimized-document.pdf')
      setStatus(`Optimized from ${(files[0].size / 1024).toFixed(0)} KB`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Optimization failed')
    } finally { setBusy(false) }
  }

  const runOcr = async () => {
    if (!files[0]) return
    setBusy(true)
    setStatus('Loading OCR engine…')
    let imageUrl: string | null = null
    try {
      if (files[0].type === 'application/pdf') {
        const pdf = await pdfjsLib.getDocument({ data: await files[0].arrayBuffer() }).promise
        const page = await pdf.getPage(1)
        const viewport = page.getViewport({ scale: 1.5 })
        const canvas = document.createElement('canvas')
        canvas.width = viewport.width
        canvas.height = viewport.height
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not create OCR canvas')
        await page.render({ canvas, canvasContext: context, viewport }).promise
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((result) => resolve(result!), 'image/png'))
        imageUrl = URL.createObjectURL(blob)
      } else {
        imageUrl = URL.createObjectURL(files[0])
      }

      const worker = await createWorker('eng')
      setStatus('Recognizing text locally…')
      const result = await worker.recognize(imageUrl)
      await worker.terminate()
      setOcrText(result.data.text)
      setStatus(`OCR complete — ${result.data.text.length} characters found`)
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'OCR failed')
    } finally {
      if (imageUrl) URL.revokeObjectURL(imageUrl)
      setBusy(false)
    }
  }

  const signPdf = async () => {
    if (!files[0]) return
    setBusy(true)
    setStatus('Add a signature image as a PDF stamp…')
    try {
      const source = await PDFDocument.load(await files[0].arrayBuffer())
      const page = source.getPage(source.getPageCount() - 1)
      const font = await source.embedFont(StandardFonts.Helvetica)
      page.drawText('Signed locally', { x: 36, y: 36, size: 12, font, color: rgb(0.25, 0.25, 0.25) })
      downloadBytes(await source.save(), 'signed-document.pdf')
      setStatus('Signed copy downloaded')
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Signing failed')
    } finally { setBusy(false) }
  }

  const execute = () => {
    if (activeTool === 'merge') mergePdfs()
    if (activeTool === 'split') splitPdf()
    if (activeTool === 'organize') applyOrganize()
    if (activeTool === 'images') imagesToPdf()
    if (activeTool === 'convert') pdfToImages()
    if (activeTool === 'compress') optimizePdf()
    if (activeTool === 'ocr') runOcr()
    if (activeTool === 'sign') signPdf()
  }

  const movePage = (index: number, direction: -1 | 1) => {
    setPageItems((items) => {
      const target = index + direction
      if (target < 0 || target >= items.length) return items
      const copy = [...items]
      ;[copy[index], copy[target]] = [copy[target], copy[index]]
      return copy
    })
  }

  const rotatePage = (id: string) => {
    setPageItems((items) => items.map((item) => item.id === id
      ? { ...item, rotation: (item.rotation + 90) % 360 }
      : item))
  }

  const removePage = (id: string) => setPageItems((items) => items.filter((item) => item.id !== id))

  const isReady = files.length > 0 && (activeTool !== 'merge' || files.length > 1)

  return (
    <div className="app-shell">
      <aside className={mobileMenu ? 'sidebar open' : 'sidebar'}>
        <div className="brand">
          <div className="brand-mark"><ShieldCheck size={22} /></div>
          <span>PDF<span>Forge</span></span>
          <button className="close-mobile" onClick={() => setMobileMenu(false)}><X size={20} /></button>
        </div>

        <nav className="tool-nav">
          <p className="nav-label">PDF tools</p>
          {tools.map((tool) => {
            const Icon = tool.icon
            return (
              <button
                key={tool.id}
                className={activeTool === tool.id ? 'nav-item active' : 'nav-item'}
                onClick={() => { setActiveTool(tool.id); reset(); setMobileMenu(false) }}
              >
                <Icon size={17} />
                <span>{tool.title}</span>
              </button>
            )
          })}
        </nav>

        <div className="privacy-card">
          <Lock size={17} />
          <div><strong>100% private</strong><span>Files stay on this device</span></div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <button className="menu-button" onClick={() => setMobileMenu(true)}><Menu size={21} /></button>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{active.title}</strong></div>
          <div className="local-badge"><span></span> Local processing</div>
        </header>

        <div className="content">
          <div className="page-heading">
            <div>
              <p className="eyebrow">{active.description}</p>
              <h1>{active.title}</h1>
            </div>
            {files.length > 0 && <button className="ghost-button" onClick={reset}><Trash2 size={16} /> Clear</button>}
          </div>

          {files.length === 0 ? (
            <button className="dropzone" onClick={() => fileInput.current?.click()}>
              <div className="upload-icon"><UploadCloud size={30} /></div>
              <h2>Drop {activeTool === 'images' ? 'images' : 'PDF files'} here</h2>
              <p>or <span>choose from your computer</span></p>
              <small>{activeTool === 'images' ? 'JPG, PNG or WebP' : 'PDF documents · processed locally'}</small>
              <input
                ref={fileInput}
                type="file"
                accept={accept}
                multiple={activeTool === 'merge' || activeTool === 'images'}
                onChange={(event) => addFiles(event.target.files)}
              />
            </button>
          ) : (
            <>
              <section className="file-strip">
                {files.map((file, index) => (
                  <div className="file-chip" key={`${file.name}-${index}`}>
                    <div className="file-icon"><FileText size={19} /></div>
                    <div className="file-meta"><strong>{file.name}</strong><span>{(file.size / 1024).toFixed(0)} KB</span></div>
                    <button onClick={() => removeFile(index)} aria-label={`Remove ${file.name}`}><X size={16} /></button>
                  </div>
                ))}
                {(activeTool === 'merge' || activeTool === 'images') && (
                  <button className="add-more" onClick={() => fileInput.current?.click()}><UploadCloud size={18} /> Add more</button>
                )}
                <input ref={fileInput} type="file" accept={accept} multiple={activeTool === 'merge' || activeTool === 'images'} onChange={(event) => addFiles(event.target.files)} />
              </section>

              {(activeTool === 'organize') && (
                <section className="pages-grid">
                  {pageItems.map((item, index) => (
                    <div className="page-card" key={item.id}>
                      <div className="page-preview">
                        {thumbnails[item.id] ? <img src={thumbnails[item.id]} alt={`Page ${item.pageNumber}`} /> : <FileText size={32} />}
                      </div>
                      <div className="page-actions">
                        <span>{index + 1}</span>
                        <button onClick={() => movePage(index, -1)} aria-label="Move left"><ChevronLeft size={15} /></button>
                        <button onClick={() => movePage(index, 1)} aria-label="Move right"><ChevronRight size={15} /></button>
                        <button onClick={() => rotatePage(item.id)} aria-label="Rotate"><RotateCcw size={15} /></button>
                        <button onClick={() => removePage(item.id)} aria-label="Delete"><Trash2 size={15} /></button>
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {(activeTool === 'split') && (
                <section className="options-panel">
                  <label>Pages to extract</label>
                  <input value={pageRange} onChange={(event) => setPageRange(event.target.value)} placeholder="Example: 1-3, 5, 8-10" />
                  <p>Separate individual pages with commas. Use a dash for ranges.</p>
                </section>
              )}

              {(activeTool === 'ocr') && (
                <section className="ocr-panel">
                  {ocrText ? <textarea value={ocrText} readOnly aria-label="Extracted text" /> : <p>OCR scans text from a PDF or image using your device. It never uploads files.</p>}
                </section>
              )}

              {ocrText && activeTool === 'ocr' && (
                <button className="secondary-action" onClick={() => {
                  const blob = new Blob([ocrText], { type: 'text/plain' })
                  const url = URL.createObjectURL(blob)
                  const link = document.createElement('a'); link.href = url; link.download = 'extracted-text.txt'; link.click()
                  URL.revokeObjectURL(url)
                }}>Download text</button>
              )}

              {status && <div className="status"><Eye size={16} /> {status}</div>}

              <div className="action-bar">
                <button className="secondary-action" onClick={reset}>Cancel</button>
                <button className="primary-action" disabled={!isReady || busy} onClick={execute}>
                  {busy ? 'Processing…' : active.title}
                  <ChevronRight size={18} />
                </button>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

export default App
