import type { PlaylistDraft, PodcastEpisode, PodcastShow, ScoredItem } from './types.js';
/**
 * Draft a playlist from scored episodes: take the top `limit` episodes
 * (score desc, default 10) and assemble playlist items from episode + show
 * (title, showTitle, audioUrl, spotifyUri for spotify: ids, imageUrl).
 */
export declare function draftPlaylist(options: {
    title: string;
    episodes: ScoredItem<PodcastEpisode>[];
    shows: Record<string, PodcastShow> | Map<string, PodcastShow>;
    providerTarget?: 'm3u' | 'spotify' | 'none';
    limit?: number;
}): PlaylistDraft;
//# sourceMappingURL=playlist.d.ts.map