/**
 * Build an M3U playlist: `#EXTM3U` header, optional `#PLAYLIST:<title>`,
 * then per item an `#EXTINF:-1,author - title` line (duration -1 when
 * unknown) followed by audioUrl / spotifyUri.
 */
export function buildM3u(items, options = {}) {
    const lines = ['#EXTM3U'];
    if (options.title)
        lines.push(`#PLAYLIST:${options.title}`);
    for (const item of items) {
        const display = item.author ? `${item.author} - ${item.title}` : item.title;
        lines.push(`#EXTINF:-1,${display}`);
        lines.push(item.audioUrl ?? item.spotifyUri ?? '');
    }
    return lines.join('\n') + '\n';
}
/**
 * Parse an M3U playlist back into playlist items. The display part of each
 * `#EXTINF` line is split on the first " - " into author and title; the
 * following URL line becomes audioUrl (or spotifyUri for spotify: URIs).
 */
export function parseM3u(text) {
    const items = [];
    let pendingDisplay = null;
    for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line)
            continue;
        if (line.startsWith('#EXTINF:')) {
            const commaIndex = line.indexOf(',');
            pendingDisplay = commaIndex >= 0 ? line.slice(commaIndex + 1).trim() : '';
        }
        else if (line.startsWith('#')) {
            continue;
        }
        else if (pendingDisplay !== null) {
            const separator = pendingDisplay.indexOf(' - ');
            const item = separator >= 0
                ? { title: pendingDisplay.slice(separator + 3), author: pendingDisplay.slice(0, separator) }
                : { title: pendingDisplay };
            if (line.startsWith('spotify:'))
                item.spotifyUri = line;
            else
                item.audioUrl = line;
            items.push(item);
            pendingDisplay = null;
        }
    }
    return items;
}
