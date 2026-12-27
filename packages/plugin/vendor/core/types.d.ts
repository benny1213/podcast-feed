/** A single message in a conversation. */
export interface ConversationMessage {
    role: 'user' | 'assistant';
    text: string;
}
/** A recent AI conversation (one session). */
export interface Conversation {
    id: string;
    title?: string;
    /** ISO 8601 timestamp of the conversation's last update. */
    updatedAt: string;
    messages: ConversationMessage[];
}
/** A single taste term. */
export interface TasteTerm {
    /** A word or word pair, e.g. "ai", "科技", "人工智能". */
    term: string;
    /** Weight in (0, 1]; normalized within a profile so the terms sum to ≈ 1. */
    weight: number;
}
/** The persisted taste profile (main structure). */
export interface TasteProfile {
    schemaVersion: 1;
    /** ISO 8601 timestamp of the most recent scan. */
    updatedAt: string;
    terms: TasteTerm[];
    /** Number of conversations included in the statistics. */
    sourceCount: number;
    /** Scan window in days. */
    windowDays: number;
}
export type PodcastProvider = 'spotify' | 'rss' | 'xiaoyuzhou';
/** A podcast show. */
export interface PodcastShow {
    /** Provider-unique id: spotify:<id>, or the feed URL itself for rss/xiaoyuzhou. */
    id: string;
    provider: PodcastProvider;
    title: string;
    description: string;
    author?: string;
    imageUrl?: string;
    /** Subscription URL for rss / xiaoyuzhou shows. */
    feedUrl?: string;
    categories: string[];
}
/** A single podcast episode. */
export interface PodcastEpisode {
    id: string;
    showId: string;
    title: string;
    description: string;
    audioUrl?: string;
    /** ISO 8601. */
    publishedAt?: string;
    durationSec?: number;
    imageUrl?: string;
}
/** A scored item with recommendation reasons. */
export interface ScoredItem<T> {
    item: T;
    /** Normalized score in 0..1. */
    score: number;
    /** Why the item is recommended (1-3 short English sentences, e.g. 'matches topic "ai" (weight 0.31)'). */
    reasons: string[];
}
export interface PlaylistItem {
    title: string;
    /** Show name. */
    showTitle?: string;
    author?: string;
    audioUrl?: string;
    imageUrl?: string;
    /** spotify:episode:<id> */
    spotifyUri?: string;
}
export interface PlaylistDraft {
    title: string;
    description: string;
    items: PlaylistItem[];
    /** ISO 8601. */
    createdAt: string;
    providerTarget: 'm3u' | 'spotify' | 'none';
}
/** A single OPML outline entry pointing at a feed. */
export interface OpmlOutline {
    title: string;
    feedUrl: string;
}
/** Parsed RSS 2.0 feed. */
export interface ParsedRss {
    title: string;
    description?: string;
    imageUrl?: string;
    episodes: Array<{
        title: string;
        description: string;
        audioUrl?: string;
        publishedAt?: string;
        durationSec?: number;
        imageUrl?: string;
    }>;
}
/** A single music track. */
export interface MusicTrack {
    /** spotify:<id> */
    id: string;
    title: string;
    /** Comma-joined artist names. */
    artist: string;
    album: string;
    imageUrl?: string;
    durationSec?: number;
}
export interface SpotifyCredentials {
    accessToken: string;
    /** Epoch milliseconds, optional. */
    expiresAt?: number;
}
export interface XiaoyuzhouLibrary {
    shows: PodcastShow[];
    importedAt: string;
}
//# sourceMappingURL=types.d.ts.map