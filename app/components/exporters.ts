export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Blueprint look for exports: light colours become blueprint blue, dark ink becomes white, keeping the relative
 * tones so walls, floors, lawn and furniture stay distinguishable.
 */
function blueprintColor(hex: string): string {
  const h = hex.length === 4 ? hex.slice(1).split('').map((c) => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const t = 1 - lum; // dark ink -> 1 (white), paper -> 0 (blue)
  const base = [16, 58, 110];
  const top = [235, 243, 255];
  const k = Math.pow(t, 0.8);
  return '#' + base.map((c, i) => Math.round(c + (top[i] - c) * k).toString(16).padStart(2, '0')).join('');
}

function toBlueprint(svgText: string): string {
  return svgText.replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, (m) => blueprintColor(m)).replace(/(fill|stroke)="white"/g, '$1="#103a6e"');
}

/** The drawing as a file of its own, `w` x `h` pixels (24 to the foot unless given). */
export function svgText(svg: SVGSVGElement, w = svg.viewBox.baseVal.width * 24, h = svg.viewBox.baseVal.height * 24): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(Math.round(w)));
  clone.setAttribute('height', String(Math.round(h)));
  return new XMLSerializer()
    .serializeToString(clone)
    .replace(/var\(--font-mono\)/g, 'Menlo, Consolas, monospace')
    .replace(/var\(--font-sans\)/g, 'Helvetica, Arial, sans-serif');
}

export function downloadSvg(svg: SVGSVGElement, name: string, blueprint = false) {
  const text = svgText(svg);
  save(new Blob([blueprint ? toBlueprint(text) : text], { type: 'image/svg+xml' }), name);
}

export function downloadPng(svg: SVGSVGElement, name: string, blueprint = false) {
  const text = blueprint ? toBlueprint(svgText(svg)) : svgText(svg);
  const img = new Image();
  const vb = svg.viewBox.baseVal;
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vb.width * 24);
    canvas.height = Math.round(vb.height * 24);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = blueprint ? '#103a6e' : '#fffdf8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((b) => b && save(b, name), 'image/png');
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
}

export function downloadJson(data: unknown, name: string) {
  save(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name);
}

/** AutoCAD DXF of one floor; `in` opens in architectural feet-inches, `mm` in millimetres. */
export async function downloadDxf(layout: import('@/lib/schema').Layout, floor: number, units: 'in' | 'mm', name: string) {
  const { layoutToDxf } = await import('@/lib/export/dxf');
  save(new Blob([layoutToDxf(layout, floor, units)], { type: 'application/dxf' }), name);
}
/** Any text file (CSV, DXF built elsewhere). */
export function downloadText(text: string, name: string, type = 'text/plain') {
  save(new Blob([text], { type }), name);
}
