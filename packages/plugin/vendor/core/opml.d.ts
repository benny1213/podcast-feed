import type { OpmlOutline } from './types.js';
/** Parse an OPML document into its title and feed outlines. */
export declare function parseOpml(xml: string): {
    title?: string;
    shows: OpmlOutline[];
};
/**
 * Build a standard OPML 2.0 document (head/title, dateCreated, body) with one
 * `outline type="rss" text=title xmlUrl=feedUrl` entry per show.
 */
export declare function buildOpml(shows: OpmlOutline[], options?: {
    title?: string;
}): string;
//# sourceMappingURL=opml.d.ts.map