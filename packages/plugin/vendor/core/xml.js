// Internal XML helpers shared by the OPML and RSS parsers.
// Not exported from the package root.
import { XMLParser } from 'fast-xml-parser';
/** Create a fast-xml-parser instance with the options this package relies on. */
export function createXmlParser() {
    return new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        parseTagValue: false,
        trimValues: true,
    });
}
/** Coerce an unknown parser node to a plain record. */
export function asRecord(value) {
    return (value && typeof value === 'object' ? value : {});
}
/** Convert a parser value (or attribute-bearing `#text` record) to trimmed text, or undefined when empty. */
export function toText(value) {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : undefined;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const record = value;
        return toText(record['#text'] ?? record['__cdata']);
    }
    return undefined;
}
