/**
 * Default stopword list (mixed English and Chinese) used when tokenizing.
 * Exported so tests and consumers can inspect or extend it.
 */
export declare const DEFAULT_STOPWORDS: string[];
/**
 * Tokenize text into lowercase English words plus CJK bigrams,
 * dropping stopwords and duplicates.
 *
 * "人工智能" yields ["人工", "工智", "智能"]. Returns a deduplicated
 * word list in order of first appearance.
 */
export declare function tokenize(text: string, options?: {
    stopwords?: string[];
}): string[];
//# sourceMappingURL=tokenize.d.ts.map