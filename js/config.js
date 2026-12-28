export const firebaseConfig = {
  apiKey: 'AIzaSyC4-nE1PTryS8MioJT9ay6Fd-tSyW4_EBg',
  authDomain: 'kinetic-1fdd0.firebaseapp.com',
  projectId: 'kinetic-1fdd0',
  storageBucket: 'kinetic-1fdd0.firebasestorage.app',
  messagingSenderId: '184182854781',
  appId: '1:184182854781:web:068c69081ef4d47fd2cd14',
  measurementId: 'G-VW2RR811V6'
};
export const FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
export const DEFAULT_MODEL = 'gemini-3.8-flash';
export const FALLBACK_MODELS = ['gemini-3.6-flash', 'gemini-3.5-flash-lite'];

/* kind: wiki | hn | dev | rss. color is the source badge. */
export const SOURCES = [
  { id: 'wiki', name: 'Wikipedia', kind: 'wiki', color: '#3a3a40', sections: ['world'] },
  { id: 'bbc-world', name: 'BBC World', kind: 'rss', color: '#b80000', sections: ['world'], url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { id: 'bbc-biz', name: 'BBC Business', kind: 'rss', color: '#8a1538', sections: ['business'], url: 'https://feeds.bbci.co.uk/news/business/rss.xml' },
  { id: 'verge', name: 'The Verge', kind: 'rss', color: '#5200ff', sections: ['technology'], url: 'https://www.theverge.com/rss/index.xml' },
  { id: 'hn', name: 'Hacker News', kind: 'hn', color: '#b34700', sections: ['technology'] },
  { id: 'dev', name: 'DEV', kind: 'dev', color: '#101014', sections: ['technology'] },
  { id: 'bbc-sci', name: 'BBC Science', kind: 'rss', color: '#00695c', sections: ['science'], url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
  { id: 'bbc-health', name: 'BBC Health', kind: 'rss', color: '#1b6e3c', sections: ['health'], url: 'https://feeds.bbci.co.uk/news/health/rss.xml' },
  { id: 'bbc-sport', name: 'BBC Sport', kind: 'rss', color: '#806000', sections: ['sport'], url: 'https://feeds.bbci.co.uk/sport/rss.xml' },
  { id: 'nasa-yt', name: 'NASA Video', kind: 'rss', color: '#0b3d91', sections: ['science'], url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCLA_DiR1FfKNvjuUpBHmylQ' }
];

export const SECTIONS = [
  { id: 'world', name: 'World', on: true },
  { id: 'technology', name: 'Technology', on: true },
  { id: 'business', name: 'Business', on: true },
  { id: 'science', name: 'Science', on: true },
  { id: 'health', name: 'Health', on: false },
  { id: 'sport', name: 'Sport', on: false }
];
