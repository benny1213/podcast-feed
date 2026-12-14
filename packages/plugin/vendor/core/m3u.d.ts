import type { PlaylistItem } from './types.js';
/**
 * Build an M3U playlist: `#EXTM3U` header, optional `#PLAYLIST:<title>`,
 * then per item an `#EXTINF:-1,author - title` line (duration -1 when
 * unknown) followed by audioUrl / spotifyUri.
 */
export declare function buildM3u(items: PlaylistItem[], options?: {
    title?: string;
}): string;
/**
 * Parse an M3U playlist back into playlist items. The display part of each
 * `#EXTINF` line is split on the first " - " into author and title; the
 * following URL line becomes audioUrl (or spotifyUri for spotify: URIs).
 */
export declare function parseM3u(text: string): PlaylistItem[];
//# sourceMappingURL=m3u.d.ts.map