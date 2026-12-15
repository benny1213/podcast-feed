const SPOTIFY_BASE_URL = 'https://api.spotify.com/v1';
/** Spotify accepts at most 100 episode URIs per addEpisodes request. */
const MAX_EPISODES_PER_REQUEST = 100;
/** Error thrown for non-2xx Spotify API responses. */
export class SpotifyApiError extends Error {
    /** HTTP status code of the failed response. */
    status;
    /** Body text of the failed response. */
    body;
    constructor(status, body) {
        const summary = body.length > 300 ? `${body.slice(0, 300)}…` : body;
        const hint = status === 401 ? ' (access token expired or invalid)' : '';
        super(`Spotify API error ${status}${hint}: ${summary}`);
        this.name = 'SpotifyApiError';
        this.status = status;
        this.body = body;
    }
}
/**
 * Minimal Spotify Web API client.
 *
 * Uses the injected `fetch` implementation (defaults to the global one) and
 * sends `Authorization: Bearer <token>`. When credentials are provided as a
 * function, they are re-resolved before every request.
 */
export class SpotifyApi {
    credentials;
    fetchImpl;
    constructor(credentials, fetchImpl) {
        this.credentials = credentials;
        this.fetchImpl = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
    }
    async getCredentials() {
        return typeof this.credentials === 'function' ? this.credentials() : this.credentials;
    }
    async request(path, init = {}) {
        const credentials = await this.getCredentials();
        const headers = new Headers(init.headers);
        headers.set('Authorization', `Bearer ${credentials.accessToken}`);
        const response = await this.fetchImpl(`${SPOTIFY_BASE_URL}${path}`, { ...init, headers });
        if (!response.ok) {
            const body = await response.text().catch(() => '');
            throw new SpotifyApiError(response.status, body);
        }
        return (await response.json());
    }
    static buildSearchParams(type, query, limit) {
        const params = new URLSearchParams({ type, q: query });
        if (limit !== undefined)
            params.set('limit', String(limit));
        return params.toString();
    }
    /** Fetch the current user's profile. */
    async me() {
        const data = await this.request('/me');
        return { id: data.id, displayName: data.display_name };
    }
    /** Search for shows via GET /v1/search?type=show. */
    async searchShows(query, limit) {
        const data = await this.request(`/search?${SpotifyApi.buildSearchParams('show', query, limit)}`);
        return (data.shows?.items ?? []).map((show) => ({
            id: `spotify:${show.id}`,
            provider: 'spotify',
            title: show.name,
            description: show.description ?? '',
            author: show.publisher ?? undefined,
            imageUrl: show.images?.[0]?.url,
            categories: [],
        }));
    }
    /** Search for episodes via GET /v1/search?type=episode. */
    async searchEpisodes(query, limit) {
        const data = await this.request(`/search?${SpotifyApi.buildSearchParams('episode', query, limit)}`);
        return (data.episodes?.items ?? []).map((episode) => ({
            id: `spotify:${episode.id}`,
            // Spotify returns `show: null` for a subset of search hits; keep the
            // episode (it is still playable) and key it under a synthetic show id.
            showId: typeof episode.show?.id === 'string' ? `spotify:${episode.show.id}` : `spotify:episode:${episode.id}`,
            title: episode.name,
            description: episode.description ?? '',
            audioUrl: episode.audio_preview_url ?? undefined,
            publishedAt: episode.release_date,
            durationSec: episode.duration_ms !== undefined ? Math.round(episode.duration_ms / 1000) : undefined,
            imageUrl: episode.images?.[0]?.url,
        }));
    }
    /** Search for music tracks via GET /v1/search?type=track. */
    async searchTracks(query, limit) {
        const data = await this.request(`/search?${SpotifyApi.buildSearchParams('track', query, limit)}`);
        return (data.tracks?.items ?? []).map((track) => ({
            id: `spotify:${track.id}`,
            title: track.name,
            artist: track.artists?.map((artist) => artist.name).filter((name) => typeof name === 'string' && name !== '').join(', ') ?? '',
            album: track.album?.name ?? '',
            imageUrl: track.album?.images?.[0]?.url,
            durationSec: track.duration_ms !== undefined ? Math.round(track.duration_ms / 1000) : undefined,
        }));
    }
    /**
     * Create a playlist via POST /me/playlists (the February 2026 endpoint;
     * the legacy /users/{userId}/playlists endpoint now returns 403 for
     * development-mode apps). The `userId` parameter is kept for call-site
     * compatibility and ignored.
     */
    async createPlaylist(userId, name, description) {
        void userId;
        const body = { name };
        if (description !== undefined)
            body.description = description;
        const data = await this.request('/me/playlists', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        return { id: data.id, uri: data.uri, externalUrl: data.external_urls?.spotify ?? '' };
    }
    /**
     * Add episode URIs to a playlist via POST /playlists/{id}/items (the
     * February 2026 endpoint; /playlists/{id}/tracks returns 403 for
     * development-mode apps), chunked into batches of at most 100 URIs.
     */
    async addEpisodes(playlistId, episodeUris) {
        let snapshotId = '';
        for (let i = 0; i < episodeUris.length; i += MAX_EPISODES_PER_REQUEST) {
            const uris = episodeUris.slice(i, i + MAX_EPISODES_PER_REQUEST);
            const data = await this.request(`/playlists/${encodeURIComponent(playlistId)}/items`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ uris }),
            });
            if (data.snapshot_id !== undefined)
                snapshotId = data.snapshot_id;
        }
        return { snapshotId };
    }
}
