import { XMLParser } from 'fast-xml-parser';
/** Create a fast-xml-parser instance with the options this package relies on. */
export declare function createXmlParser(): XMLParser;
/** Coerce an unknown parser node to a plain record. */
export declare function asRecord(value: unknown): Record<string, unknown>;
/** Convert a parser value (or attribute-bearing `#text` record) to trimmed text, or undefined when empty. */
export declare function toText(value: unknown): string | undefined;
//# sourceMappingURL=xml.d.ts.map