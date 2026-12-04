function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function serialize(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const vb = svg.viewBox.baseVal;
  clone.setAttribute('width', String(Math.round(vb.width * 24)));
  clone.setAttribute('height', String(Math.round(vb.height * 24)));
  return new XMLSerializer()
    .serializeToString(clone)
    .replace(/var\(--font-mono\)/g, 'Menlo, Consolas, monospace')
    .replace(/var\(--font-sans\)/g, 'Helvetica, Arial, sans-serif');
}

export function downloadSvg(svg: SVGSVGElement, name: string) {
  save(new Blob([serialize(svg)], { type: 'image/svg+xml' }), name);
}

export function downloadPng(svg: SVGSVGElement, name: string) {
  const text = serialize(svg);
  const img = new Image();
  const vb = svg.viewBox.baseVal;
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vb.width * 24);
    canvas.height = Math.round(vb.height * 24);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fffdf8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((b) => b && save(b, name), 'image/png');
  };
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(text)}`;
}

export function downloadJson(data: unknown, name: string) {
  save(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name);
}
