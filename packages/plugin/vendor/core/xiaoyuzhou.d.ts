import type { XiaoyuzhouLibrary } from './types.js';
/**
 * Build a subscription library from an OPML export of the Xiaoyuzhou app.
 * Purely offline: no public Xiaoyuzhou API is used; RSS fetching is left to
 * the plugin layer via parseRss.
 */
export declare function xiaoyuzhouImportOpml(opmlXml: string): XiaoyuzhouLibrary;
//# sourceMappingURL=xiaoyuzhou.d.ts.map