/** Shrinks a photo to at most 1600 px, which also drops its location data. */
export async function shrink(file: Blob, max = 1600): Promise<Blob> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('This photo could not be opened. Try a JPG or PNG.') })
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * k)
  canvas.height = Math.round(bmp.height * k)
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('This photo could not be opened.'))), 'image/jpeg', 0.82))
}

export const dataUrl = (b: Blob) =>
  new Promise<string>((ok) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.readAsDataURL(b)
  })

/** Reads text from a PDF in the browser. A scanned PDF has none, so its pages become pictures instead. */
export async function readDocument(file: File): Promise<{ text: string; images: string[] }> {
  if (file.type.startsWith('image/')) return { text: '', images: [await dataUrl(await shrink(file))] }
  if (file.type.startsWith('text/')) return { text: (await file.text()).slice(0, 60000), images: [] }
  if (file.type !== 'application/pdf') throw new Error('Use a PDF, a photo or a text file. For a Word file, copy the text and paste it.')
  // The legacy build also runs in Safari before 18.4, which has no global Iterator.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    .catch(() => { throw new Error('This PDF could not be opened. It may have a password.') })
  let text = ''
  for (let n = 1; n <= Math.min(pdf.numPages, 15); n++) {
    const { items } = await (await pdf.getPage(n)).getTextContent()
    for (const i of items) if ('str' in i) text += i.str + (i.hasEOL ? '\n' : '')
    text += '\n'
  }
  if (text.replace(/\s/g, '').length > 40) return { text: text.slice(0, 60000), images: [] }
  const images: string[] = []
  for (let n = 1; n <= Math.min(pdf.numPages, 3); n++) {
    const page = await pdf.getPage(n)
    const viewport = page.getViewport({ scale: 1.6 })
    const canvas = document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    images.push(canvas.toDataURL('image/jpeg', 0.8))
  }
  return { text: '', images }
}
