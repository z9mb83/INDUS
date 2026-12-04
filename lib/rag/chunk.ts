export interface Chunk {
  id: string;
  source: string; // file name
  title: string; // "Doc title > Section"
  text: string;
}

/** Split a markdown knowledge file into one chunk per "## " section. */
export function chunkMarkdown(source: string, md: string): Chunk[] {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const docTitle = (lines.find((l) => l.startsWith('# ')) ?? source).replace(/^#\s+/, '').trim();
  const chunks: Chunk[] = [];
  let section = '';
  let body: string[] = [];
  const flush = () => {
    const text = body.join(' ').replace(/\s+/g, ' ').trim();
    if (section && text) {
      const slug = section.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
      chunks.push({ id: `${source.replace(/\.md$/, '')}#${slug}`, source, title: `${docTitle} > ${section}`, text });
    }
  };
  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush();
      section = line.replace(/^##\s+/, '').trim();
      body = [];
    } else if (!line.startsWith('# ')) body.push(line);
  }
  flush();
  return chunks;
}

const STOP = new Set(
  'a an the and or of to in on for with is are be by as at it its this that from into not no should must can may than then also any each other per use used go goes where what how which do does i my me we our you your want need make keep put place'.split(
    ' ',
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/[\s-]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => t.replace(/(ies)$/, 'y').replace(/(s)$/, '').replace(/(ing)$/, ''));
}
