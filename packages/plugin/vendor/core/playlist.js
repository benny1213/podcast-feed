function findShow(shows, showId) {
    return shows instanceof Map ? shows.get(showId) : shows[showId];
}
/**
 * Draft a playlist from scored episodes: take the top `limit` episodes
 * (score desc, default 10) and assemble playlist items from episode + show
 * (title, showTitle, audioUrl, spotifyUri for spotify: ids, imageUrl).
 */
export function draftPlaylist(options) {
    const { title, episodes, shows } = options;
    const providerTarget = options.providerTarget ?? 'm3u';
    const limit = options.limit ?? 10;
    const selected = [...episodes].sort((a, b) => b.score - a.score).slice(0, limit);
    const items = selected.map(({ item: episode }) => {
        const show = findShow(shows, episode.showId);
        const playlistItem = { title: episode.title };
        if (show)
            playlistItem.showTitle = show.title;
        if (episode.audioUrl)
            playlistItem.audioUrl = episode.audioUrl;
        if (episode.imageUrl)
            playlistItem.imageUrl = episode.imageUrl;
        if (episode.id.startsWith('spotify:episode:'))
            playlistItem.spotifyUri = episode.id;
        else if (episode.id.startsWith('spotify:'))
            playlistItem.spotifyUri = `spotify:episode:${episode.id.slice('spotify:'.length)}`;
        return playlistItem;
    });
    return {
        title,
        description: `Auto-generated playlist with ${items.length} episode(s) matched to your taste`,
        items,
        createdAt: new Date().toISOString(),
        providerTarget,
    };
}
