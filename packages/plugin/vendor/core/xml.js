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
/** Convert a parser value to trimmed text, or undefined when empty. */
export function toText(value) {
    if (typeof value !== 'string')
        return undefined;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
}
