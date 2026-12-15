import type { MusicTrack, PodcastEpisode, PodcastShow, SpotifyCredentials } from './types.js';
/** Error thrown for non-2xx Spotify API responses. */
export declare class SpotifyApiError extends Error {
    /** HTTP status code of the failed response. */
    readonly status: number;
    /** Body text of the failed response. */
    readonly body: string;
    constructor(status: number, body: string);
}
/**
 * Minimal Spotify Web API client.
 *
 * Uses the injected `fetch` implementation (defaults to the global one) and
 * sends `Authorization: Bearer <token>`. When credentials are provided as a
 * function, they are re-resolved before every request.
 */
export declare class SpotifyApi {
    private readonly credentials;
    private readonly fetchImpl;
    constructor(credentials: SpotifyCredentials | (() => Promise<SpotifyCredentials>), fetchImpl?: typeof fetch);
    private getCredentials;
    private request;
    private static buildSearchParams;
    /** Fetch the current user's profile. */
    me(): Promise<{
        id: string;
        displayName: string;
    }>;
    /** Search for shows via GET /v1/search?type=show. */
    searchShows(query: string, limit?: number): Promise<PodcastShow[]>;
    /** Search for episodes via GET /v1/search?type=episode. */
    searchEpisodes(query: string, limit?: number): Promise<PodcastEpisode[]>;
    /** Search for music tracks via GET /v1/search?type=track. */
    searchTracks(query: string, limit?: number): Promise<MusicTrack[]>;
    /**
     * Create a playlist via POST /me/playlists (the February 2026 endpoint;
     * the legacy /users/{userId}/playlists endpoint now returns 403 for
     * development-mode apps). The `userId` parameter is kept for call-site
     * compatibility and ignored.
     */
    createPlaylist(userId: string, name: string, description?: string): Promise<{
        id: string;
        uri: string;
        externalUrl: string;
    }>;
    /**
     * Add episode URIs to a playlist via POST /playlists/{id}/items (the
     * February 2026 endpoint; /playlists/{id}/tracks returns 403 for
     * development-mode apps), chunked into batches of at most 100 URIs.
     */
    addEpisodes(playlistId: string, episodeUris: string[]): Promise<{
        snapshotId: string;
    }>;
}
//# sourceMappingURL=spotify.d.ts.map