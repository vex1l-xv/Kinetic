/* Keyless feeds. Everything returned here is untrusted text: render with textContent only. */
import { get, set } from './db.js';

const FRESH = 10 * 60 * 1000;

export function safeUrl(u) {
  try {
    const url = new URL(String(u).trim());
    if (url.protocol === 'http:') url.protocol = 'https:';
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

export function plain(html = '') {
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  doc.querySelectorAll('script,style').forEach(n => n.remove());
  return doc.body.textContent.replace(/\s+/g, ' ').trim();
}

export const youtubeId = u => String(u).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/)?.[1] || '';

async function request(url, as = 'json') {
  const res = await fetch(url, { signal: AbortSignal.timeout(9000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res[as]();
}

function story(source, raw) {
  const url = safeUrl(raw.url);
  const yt = youtubeId(url);
  const image = safeUrl(raw.image) || (yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '');
  return {
    id: url || `${source.id}:${raw.title}`,
    url,
    title: plain(raw.title),
    summary: plain(raw.summary).slice(0, 900),
    image,
    fallback: safeUrl(raw.fallback),
    full: safeUrl(raw.full) || image,
    video: safeUrl(raw.video),
    youtube: yt,
    time: Date.parse(raw.time) || 0,
    source: source.name,
    sourceId: source.id,
    color: source.color
  };
}

/* DEV serves covers through a resizing CDN; the original address is encoded at the end. */
function devOriginal(u = '') {
  const at = u.indexOf('/https%3A');
  if (at < 0) return u;
  try { return decodeURIComponent(u.slice(at + 1)); } catch { return u; }
}

async function dev(source, tag) {
  const q = tag ? `tag=${encodeURIComponent(tag.toLowerCase().replace(/[^a-z0-9]/g, ''))}&top=30` : 'top=2';
  const list = await request(`https://dev.to/api/articles?${q}&per_page=20`);
  return list.map(a => story(source, {
    url: a.url, title: a.title, summary: a.description, time: a.published_at,
    image: devOriginal(a.cover_image || ''), fallback: a.cover_image
  }));
}

async function hn(source, query) {
  const path = query ? `search_by_date?tags=story&query=${encodeURIComponent(query)}` : 'search?tags=front_page';
  const data = await request(`https://hn.algolia.com/api/v1/${path}&hitsPerPage=25`);
  return data.hits.filter(h => h.title).map(h => story(source, {
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
    title: h.title, summary: h.story_text || '', time: h.created_at
  }));
}

/* Wikimedia only serves certain thumbnail widths; 960 is one of them. */
function wikiImage(page) {
  const thumb = page?.thumbnail?.source || '';
  const original = page?.originalimage;
  if (original?.width > 960 && /\/\d+px-/.test(thumb)) return thumb.replace(/\/\d+px-/, '/960px-');
  return original?.source || thumb;
}

async function wiki(source) {
  const day = offset => new Date(Date.now() - offset * 864e5).toISOString().slice(0, 10).replaceAll('-', '/');
  let data;
  for (const offset of [0, 1]) {
    try { data = await request(`https://en.wikipedia.org/api/rest_v1/feed/featured/${day(offset)}`); }
    catch (e) { if (offset) throw e; continue; }
    if (data.news?.length) break;
  }
  const make = (page, extra) => story(source, {
    url: page.content_urls?.desktop?.page, image: wikiImage(page), fallback: page.thumbnail?.source,
    full: page.originalimage?.source, time: new Date().toISOString(), ...extra
  });
  const news = (data.news || []).map(n => {
    const page = n.links.find(l => l.originalimage) || n.links[0];
    return page && make(page, { title: plain(n.story).replace(/\s*\([^)]*pictured[^)]*\)/i, ''), summary: page.extract });
  }).filter(Boolean);
  if (data.tfa) news.push(make(data.tfa, { title: data.tfa.titles?.normalized, summary: data.tfa.extract }));
  return news;
}

/* RSS: try the feed directly, then public CORS helpers. */
function parseXml(source, xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('Not a feed');
  const items = [...doc.querySelectorAll('item, entry')].slice(0, 25);
  if (!items.length) throw new Error('Empty feed');
  return items.map(el => {
    const all = [...el.getElementsByTagName('*')];
    const find = name => all.find(n => n.nodeName === name);
    const text = (...names) => names.map(n => find(n)?.textContent.trim()).find(Boolean) || '';
    const media = all.filter(n => ['enclosure', 'media:content', 'media:thumbnail'].includes(n.nodeName));
    const isVideo = n => /^video\//.test(n.getAttribute('type') || '') || n.getAttribute('medium') === 'video';
    const picture = media.filter(n => !isVideo(n) && n.getAttribute('url') && !/^audio\//.test(n.getAttribute('type') || ''))
      .sort((a, b) => (+b.getAttribute('width') || 0) - (+a.getAttribute('width') || 0))[0];
    const body = text('content:encoded', 'content', 'description', 'summary', 'media:description');
    const inline = body.match(/<img[^>]+src=["']([^"']+)/i)?.[1]?.replaceAll('&amp;', '&');
    const links = all.filter(n => n.nodeName === 'link');
    const link = links.find(n => n.getAttribute('rel') === 'alternate') || links[0];
    return fromFeed(source, {
      url: link?.getAttribute('href') || link?.textContent,
      title: text('title'), summary: text('description', 'summary', 'media:description', 'content'),
      time: text('pubDate', 'published', 'updated'),
      image: picture?.getAttribute('url') || inline,
      video: media.find(n => isVideo(n) && /\.(mp4|webm)/i.test(n.getAttribute('url')))?.getAttribute('url')
    });
  });
}

function fromFeed(source, raw) {
  const small = raw.image;
  const large = small?.includes('ichef.bbci.co.uk') ? small.replace(/\/(standard|ws)\/\d+\//, '/$1/1024/') : small;
  return story(source, { ...raw, image: large, fallback: small });
}

async function rss(source) {
  const url = encodeURIComponent(source.url);
  const attempts = [
    async () => parseXml(source, await request(source.url, 'text')),
    async () => {
      const data = await request(`https://api.rss2json.com/v1/api.json?rss_url=${url}`);
      if (data.status !== 'ok' || !data.items.length) throw new Error('Feed helper failed');
      return data.items.map(i => fromFeed(source, {
        url: i.link, title: i.title, summary: i.description,
        time: i.pubDate.replace(' ', 'T') + 'Z',
        image: i.enclosure?.type?.startsWith('video') ? i.thumbnail : i.enclosure?.link || i.enclosure?.thumbnail || i.thumbnail,
        video: i.enclosure?.type?.startsWith('video') ? i.enclosure.link : ''
      }));
    },
    async () => parseXml(source, await request(`https://api.allorigins.win/raw?url=${url}`, 'text'))
  ];
  let error;
  for (const attempt of attempts) {
    try { return await attempt(); } catch (e) { error = e; }
  }
  throw error;
}

const loaders = { wiki, hn, dev, rss };

/* Share one request between callers that ask for the same feed at once. */
const pending = new Map();
function cached(key, load, force) {
  if (!pending.has(key)) pending.set(key, fetchCached(key, load, force).finally(() => pending.delete(key)));
  return pending.get(key);
}

async function fetchCached(key, load, force) {
  const hit = await get('feeds', key);
  if (hit && (!navigator.onLine || (!force && Date.now() - hit.at < FRESH))) return hit.items;
  try {
    const items = (await load()).filter(s => s.title);
    await set('feeds', key, { at: Date.now(), items });
    return items;
  } catch (e) {
    if (hit) return hit.items;
    throw e;
  }
}

export const loadSource = (source, force) => cached(source.id, () => loaders[source.kind](source), force);

/* A custom topic searches news headlines, Hacker News and DEV at once. */
export function loadTopic(section, force) {
  const word = section.name;
  const news = { id: 'topic-news', name: 'Google News', color: '#1a5fb4', url: `https://news.google.com/rss/search?q=${encodeURIComponent(word)}&hl=en-IN&gl=IN&ceid=IN:en` };
  return cached('topic:' + word.toLowerCase(), async () => {
    const results = await Promise.allSettled([
      rss(news),
      hn({ id: 'hn', name: 'Hacker News', color: '#b34700' }, word),
      dev({ id: 'dev', name: 'DEV', color: '#101014' }, word)
    ]);
    const items = results.flatMap(r => r.status === 'fulfilled' ? r.value.slice(0, 8) : []);
    if (!items.length) throw new Error('No results');
    return items.sort((a, b) => b.time - a.time);
  }, force);
}
