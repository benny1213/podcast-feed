import type { Conversation, TasteProfile } from './types.js';
/**
 * Extract a taste profile from recent conversations.
 *
 * Only conversations updated within the window and containing at least one
 * message are counted. Each message contributes `decay * roleWeight` per
 * token, where `decay = exp(-ageDays / windowDays)`. Counts are normalized
 * (`weight = count / sum(counts)`) and the top `maxTerms` terms are kept.
 */
export declare function extractTaste(conversations: Conversation[], options?: {
    windowDays?: number;
    maxTerms?: number;
}): TasteProfile;
/**
 * Merge a previous taste profile with a newer one using
 * `merged = prev * (1 - weightNext) + next * weightNext` per term,
 * capped to `options.maxTerms` (default 30) and re-normalized afterwards.
 * `sourceCount` and `updatedAt` come from `next`.
 */
export declare function mergeTaste(prev: TasteProfile, next: TasteProfile, weightNext?: number, options?: {
    maxTerms?: number;
}): TasteProfile;
//# sourceMappingURL=taste.d.ts.map