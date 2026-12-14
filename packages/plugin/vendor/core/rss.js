import { asRecord, createXmlParser, toText } from './xml.js';
/** Pick the first enclosure-like node that carries a non-empty url attribute. */
function firstUrl(node) {
    const list = Array.isArray(node) ? node : [node];
    for (const entry of list) {
        const url = toText(asRecord(entry)['@_url']);
        if (url)
            return url;
    }
    return undefined;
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
            description: toText(item['description']) ?? '',
        };
        const audioUrl = firstUrl(item['enclosure']);
        if (audioUrl)
            episode.audioUrl = audioUrl;
        const publishedAt = normalizeDate(toText(item['pubDate']));
        if (publishedAt)
            episode.publishedAt = publishedAt;
        const durationSec = parseDuration(toText(item['itunes:duration']));
        if (durationSec !== undefined)
            episode.durationSec = durationSec;
        return episode;
    });
    const result = {
        title: toText(channel['title']) ?? '',
        episodes,
    };
    const description = toText(channel['description']);
    if (description)
        result.description = description;
    if (imageUrl)
        result.imageUrl = imageUrl;
    return result;
}
