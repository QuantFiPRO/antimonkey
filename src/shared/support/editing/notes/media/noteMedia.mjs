// The editor serializes resized images as HTML. Only image attributes are read;
// arbitrary stored HTML is never enabled in the Markdown renderer.
const IMAGE = /!\[([^\]\r\n]*)\]\(\s*(?:<([^<>\r\n]+)>|([^\s()]+))(?:\s+(?:"[^"\r\n]*"|'[^'\r\n]*'))?\s*\)|<img\b[^>]*>/gi;
const decode = value => value.replace(/&(?:amp|quot|apos|lt|gt|#39);/g, entity => ({ '&amp;': '&', '&quot;': '"', '&apos;': "'", '&#39;': "'", '&lt;': '<', '&gt;': '>' })[entity]);
const escape = value => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function htmlImage(value) {
  if (!/^<img\b[^>]*\/?\s*>$/i.test(value.trim())) return null;
  const attrs = {};
  for (const match of value.slice(4).matchAll(/([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const name = match[1].toLowerCase();
    if (["src", "alt", "title", "width", "height"].includes(name)) attrs[name] = decode(match[2] ?? match[3] ?? match[4]);
  }
  if (!attrs.src) return null;
  const dimension = key => /^\d+(?:\.\d+)?$/.test(attrs[key] ?? '') && Number(attrs[key]) > 0 && Number(attrs[key]) <= 100000 ? Number(attrs[key]) : undefined;
  return { src: attrs.src, alt: attrs.alt ?? '', title: attrs.title, width: dimension('width'), height: dimension('height') };
}

export function imageTag({ src, alt = '', title, width, height }) {
  return `<img src="${escape(src)}" alt="${escape(alt)}"${title ? ` title="${escape(title)}"` : ''}${width ? ` width="${width}"` : ''}${height ? ` height="${height}"` : ''} />`;
}

export function mapNoteImages(markdown, mapper) {
  // Leave code examples alone. Both fenced code and inline code can contain img tags.
  return markdown.split(/(^ {0,3}`{3,}[^\n]*\n[\s\S]*?^ {0,3}`{3,}[^\n]*$|^ {0,3}~{3,}[^\n]*\n[\s\S]*?^ {0,3}~{3,}[^\n]*$|`+[^`\n]*`+)/gm).map((part, index) => index % 2 ? part : part.replace(IMAGE, (whole, alt, angleSrc, src) => {
    const html = whole.startsWith('<') ? htmlImage(whole) : null;
    const source = html?.src ?? angleSrc ?? src;
    if (!source) return whole;
    const next = mapper(source);
    if (next === source) return whole;
    if (!next) return '';
    return html ? imageTag({ ...html, src: next }) : `![${alt}](${next})`;
  })).join('');
}

export function noteImageSources(markdown) {
  const sources = [];
  mapNoteImages(markdown, src => { sources.push(src); return src; });
  return sources;
}
