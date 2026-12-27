import type { PodcastEpisode, PodcastShow, ScoredItem, TasteProfile } from './types.js';
/**
 * Score a list of shows against a taste profile.
 *
 * For each show, every profile term that matches a field (case-insensitive,
 * with ASCII word boundaries for 1–2 char ASCII terms) contributes
 * `term weight × field coefficient`. Scores are normalized to 0..1 by dividing
 * by the theoretical maximum hits and the result is sorted by score desc.
 */
export declare function scoreShows(shows: PodcastShow[], taste: TasteProfile): ScoredItem<PodcastShow>[];
/**
 * Score a list of episodes against a taste profile, using the owning show's
 * title as an extra field. Output is sorted by score desc.
 */
export declare function scoreEpisodes(episodes: PodcastEpisode[], shows: Record<string, PodcastShow> | Map<string, PodcastShow>, taste: TasteProfile): ScoredItem<PodcastEpisode>[];
/**
 * Recommend up to `limit` shows and up to `limit` episodes (default 8 each),
 * both sorted by score desc.
 */
export declare function recommend(shows: PodcastShow[], episodes: PodcastEpisode[], taste: TasteProfile, options?: {
    limit?: number;
}): {
    shows: ScoredItem<PodcastShow>[];
    episodes: ScoredItem<PodcastEpisode>[];
};
//# sourceMappingURL=score.d.ts.map