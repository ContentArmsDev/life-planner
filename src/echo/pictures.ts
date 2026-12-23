/** Pictures from Wikipedia and Wikimedia Commons, which are free to show and need no key. */
export interface Picture { src: string; title: string; credit: string }

interface Page { title: string; index?: number; thumbnail?: { source: string }; pageimage?: string; imageinfo?: { thumburl?: string; mime?: string; extmetadata?: Record<string, { value: string } | undefined> }[] }

const WIDTH = '960';
const ask = async (site: string, query: Record<string, string>): Promise<Page[]> => {
  const res = await fetch(`https://${site}/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', ...query })}`);
  if (!res.ok) throw new Error(String(res.status));
  const pages = ((await res.json()) as { query?: { pages?: Page[] } }).query?.pages ?? [];
  return pages.sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
};
const plain = (html = '') => html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&[a-z]+;|&#\d+;/g, ' ').replace(/\s+/g, ' ').trim();

export async function findPictures(query: string): Promise<Picture[]> {
  const [article, files] = await Promise.all([
    // An article's main picture is nearly always a good one of its subject.
    ask('en.wikipedia.org', { generator: 'search', gsrsearch: query, gsrlimit: '1', prop: 'pageimages', piprop: 'thumbnail|name', pithumbsize: WIDTH, pilicense: 'free' }).catch(() => []),
    ask('commons.wikimedia.org', {
      generator: 'search', gsrsearch: `filetype:bitmap ${query}`, gsrnamespace: '6', gsrlimit: '8',
      prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', iiurlwidth: WIDTH,
    }).catch(() => []),
  ]);
  const main = article[0];
  const pictures: Picture[] = main?.thumbnail ? [{ src: main.thumbnail.source, title: main.title, credit: 'Wikipedia' }] : [];
  for (const f of files) {
    const info = f.imageinfo?.[0];
    if (!info?.thumburl || info.mime !== 'image/jpeg' || f.title.slice(5).replace(/ /g, '_') === main?.pageimage) continue;
    const by = plain(info.extmetadata?.Artist?.value).slice(0, 60);
    const licence = plain(info.extmetadata?.LicenseShortName?.value);
    pictures.push({ src: info.thumburl, title: f.title.replace(/^File:|\.\w+$/g, ''), credit: [by, licence, 'Wikimedia Commons'].filter(Boolean).join(', ') });
  }
  return pictures.slice(0, 5);
}
