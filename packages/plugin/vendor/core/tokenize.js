/**
 * Default stopword list (mixed English and Chinese) used when tokenizing.
 * Exported so tests and consumers can inspect or extend it.
 */
export const DEFAULT_STOPWORDS = [
    // English
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'else', 'when', 'where',
    'which', 'what', 'who', 'how', 'why', 'because', 'is', 'am', 'are', 'was',
    'were', 'be', 'been', 'being', 'do', 'does', 'did', 'doing', 'have', 'has',
    'had', 'will', 'would', 'can', 'could', 'should', 'may', 'might', 'must',
    'shall', 'i', 'you', 'he', 'she', 'it', 'we', 'they', 'me', 'him', 'her',
    'us', 'them', 'my', 'your', 'his', 'its', 'our', 'their', 'mine', 'yours',
    'hers', 'ours', 'theirs', 'this', 'that', 'these', 'those', 'to', 'of', 'in',
    'on', 'at', 'by', 'for', 'with', 'about', 'against', 'between', 'into',
    'through', 'during', 'before', 'after', 'above', 'below', 'from', 'up',
    'down', 'out', 'off', 'over', 'under', 'again', 'once', 'here', 'there',
    'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such',
    'no', 'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very',
    'also', 'as', 'just', 'like', 'get', 'got', 'go', 'going', 'know', 'think',
    'say', 'said', 'want', 'need', 'make', 'take', 'use', 'let', 'see', 'look',
    'one', 'two', 'via', 'per',
    // Chinese (single characters and common bigrams)
    '的', '了', '是', '在', '我', '你', '他', '她', '它', '们', '这', '那', '和',
    '与', '或', '但', '而', '及', '就', '都', '也', '还', '又', '再', '不', '没',
    '有', '人', '个', '一', '上', '中', '下', '前', '后', '里', '外', '大', '小',
    '多', '少', '很', '太', '更', '最', '把', '被', '让', '给', '对', '从', '向',
    '到', '去', '来', '说', '要', '会', '能', '想', '看', '呢', '吗', '吧', '啊',
    '呀', '哦', '嗯', '之', '其', '于', '以', '等', '着', '过', '得', '地',
    '什么', '怎么', '为什么', '因为', '所以', '但是', '如果', '然后', '而且',
    '不过', '可以', '应该', '需要', '现在', '已经', '一些', '一下', '这样',
    '那样', '这个', '那个', '一个', '没有', '不是', '还是', '只是', '就是',
    '我们', '你们', '他们', '它们', '自己', '大家', '觉得', '认为', '知道',
    '真的', '其实', '感觉', '东西', '事情', '问题', '时候', '时间',
    '今天', '昨天', '明天',
];
/**
 * Tokenize text into lowercase English words plus CJK bigrams,
 * dropping stopwords and duplicates.
 *
 * "人工智能" yields ["人工", "工智", "智能"]. Returns a deduplicated
 * word list in order of first appearance.
 */
export function tokenize(text, options = {}) {
    const stopwords = new Set((options.stopwords ?? DEFAULT_STOPWORDS).map((word) => word.toLowerCase()));
    const lower = text.toLowerCase();
    const tokens = [];
    const seen = new Set();
    const push = (token) => {
        if (!token || stopwords.has(token) || seen.has(token))
            return;
        seen.add(token);
        tokens.push(token);
    };
    const runPattern = /[a-z0-9]+|[\u3400-\u4dbf\u4e00-\u9fff]+/g;
    let match;
    while ((match = runPattern.exec(lower)) !== null) {
        const run = match[0];
        if (/^\d+$/.test(run)) {
            // Pure numbers carry no topic signal; skip them.
            continue;
        }
        if (/^[a-z0-9]/.test(run)) {
            // English word / number run.
            push(run);
        }
        else if (run.length === 1) {
            // Lone CJK character: keep as-is (usually filtered as a stopword).
            push(run);
        }
        else {
            // CJK run: emit overlapping bigrams.
            for (let i = 0; i < run.length - 1; i++)
                push(run.slice(i, i + 2));
        }
    }
    return tokens;
}
