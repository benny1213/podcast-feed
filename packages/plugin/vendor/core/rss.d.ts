import type { ParsedRss } from './types.js';
/**
 * Parse an RSS 2.0 feed: channel title/description, itunes:image or <image><url>
 * as the cover, and items with enclosure, pubDate and itunes:duration.
 */
export declare function parseRss(xml: string): ParsedRss;
//# sourceMappingURL=rss.d.ts.map