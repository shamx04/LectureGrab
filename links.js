// Turn a link found in Classroom into something downloadable, or null if it isn't course material.
export function parseLink(href, account = '0') {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (u.hostname === 'www.google.com' && u.pathname === '/url') {
    return parseLink(u.searchParams.get('q') || u.searchParams.get('url') || '', account);
  }
  if (!/^https?:$/.test(u.protocol)) return null;
  const auth = `authuser=${encodeURIComponent(account)}`;

  if (u.hostname === 'docs.google.com') {
    const m = u.pathname.match(/^\/(document|presentation|spreadsheets)\/(?:u\/\d+\/)?d\/([\w-]{15,})/);
    if (!m) return { kind: 'link', id: href, url: href };
    const [, type, id] = m;
    const path = { document: 'export?format=pdf&', presentation: 'export/pdf?', spreadsheets: 'export?format=xlsx&' }[type];
    return { kind: 'file', id, url: href, download: `https://docs.google.com/${type}/d/${id}/${path}${auth}` };
  }
  if (u.hostname === 'drive.google.com') {
    if (/\/folders\//.test(u.pathname)) return { kind: 'folder', id: href, url: href };
    const id = u.pathname.match(/\/file\/(?:u\/\d+\/)?d\/([\w-]{15,})/)?.[1]
      || (/^\/(open|uc)$/.test(u.pathname) && u.searchParams.get('id'));
    if (!id) return null;
    const key = u.searchParams.get('resourcekey');
    return {
      kind: 'file', id, url: href,
      download: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t&${auth}`
        + (key ? `&resourcekey=${encodeURIComponent(key)}` : ''),
    };
  }
  if (/(^|\.)(google\.com|gstatic\.com|googleusercontent\.com)$/.test(u.hostname)) return null;
  return { kind: 'link', id: href, url: href };
}

// A name that Windows, macOS and Linux all accept.
export function safeName(s, max = 80) {
  const name = [...s.replace(/[\x00-\x1f<>:"/\\|?*~]+/g, '-').replace(/\s+/g, ' ').replace(/^[. ]+/, '')]
    .slice(0, max).join('').replace(/[. ]+$/, '');
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name || 'Untitled';
}
