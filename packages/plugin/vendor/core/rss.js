import { asRecord, createXmlParser, toText } from './xml.js';
/**
 * Pick the best playable enclosure URL from one or more `<enclosure>` nodes.
 * Prefers entries carrying an `audio/*` MIME type when multiple enclosures exist,
 * falling back to the first non-empty `url` attribute.
 */
function firstAudioUrl(node) {
    const list = Array.isArray(node) ? node : [node];
    let fallback;
    for (const entry of list) {
        const record = asRecord(entry);
        const url = toText(record['@_url']);
        if (!url)
            continue;
        if (fallback === undefined)
            fallback = url;
        const mime = toText(record['@_type'])?.toLowerCase();
        if (mime && mime.startsWith('audio/'))
            return url;
    }
    return fallback;
}
/** Normalize a pubDate to ISO 8601 via Date.parse, keeping the raw value when unparseable. */
function normalizeDate(raw) {
    if (!raw)
        return undefined;
    const ms = Date.parse(raw);
    if (!Number.isNaN(ms))
        return new Date(ms).toISOString();
    return raw;
}
/** Parse an itunes:duration value: "MM:SS", "HH:MM:SS" or plain seconds. */
function parseDuration(raw) {
    if (!raw)
        return undefined;
    const value = raw.trim();
    if (!value)
        return undefined;
    if (/^\d+(\.\d+)?$/.test(value)) {
        return Math.round(Number(value));
    }
    const parts = value.split(':').map(Number);
    if (parts.some((part) => !Number.isFinite(part)))
        return undefined;
    let total;
    if (parts.length === 3)
        total = parts[0] * 3600 + parts[1] * 60 + parts[2];
    else if (parts.length === 2)
        total = parts[0] * 60 + parts[1];
    else if (parts.length === 1)
        total = parts[0];
    else
        return undefined;
    return Math.round(total);
}
/**
 * Parse an RSS 2.0 feed: channel title/description, itunes:image or <image><url>
 * as the cover, and items with enclosure, pubDate and itunes:duration.
 */
export function parseRss(xml) {
    const doc = asRecord(createXmlParser().parse(xml));
    const channel = asRecord(asRecord(doc['rss'])['channel']);
    const imageUrl = toText(asRecord(channel['itunes:image'])['@_href']) ?? toText(asRecord(channel['image'])['url']);
    const itemsRaw = channel['item'];
    const items = itemsRaw == null ? [] : Array.isArray(itemsRaw) ? itemsRaw : [itemsRaw];
    const episodes = items.map((rawItem) => {
        const item = asRecord(rawItem);
        const episode = {
            title: toText(item['title']) ?? '',
            description: toText(item['description']) ??
                toText(item['itunes:summary']) ??
                toText(item['content:encoded']) ??
                '',
        };
        const audioUrl = firstAudioUrl(item['enclosure']);
        if (audioUrl)
            episode.audioUrl = audioUrl;
        const publishedAt = normalizeDate(toText(item['pubDate']));
        if (publishedAt)
            episode.publishedAt = publishedAt;
        const durationSec = parseDuration(toText(item['itunes:duration']));
        if (durationSec !== undefined)
            episode.durationSec = durationSec;
        const epImageUrl = toText(asRecord(item['itunes:image'])['@_href']) ?? toText(asRecord(item['image'])['url']);
        if (epImageUrl)
            episode.imageUrl = epImageUrl;
        return episode;
    });
    const result = {
        title: toText(channel['title']) ?? '',
        episodes,
    };
    const description = toText(channel['description']) ?? toText(channel['itunes:summary']);
    if (description)
        result.description = description;
    if (imageUrl)
        result.imageUrl = imageUrl;
    return result;
}
