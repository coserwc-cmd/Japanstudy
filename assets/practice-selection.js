// Selection uses the existing answer ledger, so it also follows synced
// progress. Different word-question formats are one word, not fresh material.
const formats = ['input', 'reading', 'meaning', 'spelling'];
const wordKey = entry => `${entry.word.normalize('NFKC')}\u0000${entry.reading.normalize('NFKC')}`;

function wordGroups(pool, attempts, recentQuestions = []) {
  const groups = new Map(), byQuestion = new Map();
  for (const item of pool) {
    const key = wordKey(item.entry);
    if (!groups.has(key)) groups.set(key, {item, seen:false, lastSeen:0, recent:false});
    const group = groups.get(key);
    // Match only IDs supplied by this pool, never arbitrary exam/import IDs.
    for (const format of formats) byQuestion.set(`${item.entry.id}-${format}`, group);
  }
  applyHistory(byQuestion, attempts, recentQuestions);
  return [...groups.values()];
}

function questionGroups(pool, attempts, recentQuestions = []) {
  const byQuestion = new Map();
  for (const item of pool) {
    if (!byQuestion.has(item.id)) byQuestion.set(item.id, {item, seen:false, lastSeen:0, recent:false});
  }
  applyHistory(byQuestion, attempts, recentQuestions);
  return [...byQuestion.values()];
}

function applyHistory(byQuestion, attempts, recentQuestions) {
  for (const attempt of attempts) {
    const id = attempt.questionId || (typeof attempt.id === 'string' ? attempt.id.slice(attempt.id.lastIndexOf(':') + 1) : '');
    const group = byQuestion.get(id);
    if (!group) continue;
    group.seen = true;
    if (Number.isFinite(attempt.time)) group.lastSeen = Math.max(group.lastSeen, attempt.time);
  }
  for (const question of recentQuestions) {
    const group = byQuestion.get(question.id);
    if (group) group.recent = true;
  }
}

function coverage(groups) {
  const seen = groups.filter(group => group.seen).length;
  return {total:groups.length, seen, unseen:groups.length - seen};
}

function select(groups, count, random) {
  for (let i = groups.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [groups[i], groups[j]] = [groups[j], groups[i]];
  }
  groups.sort((a, b) => Number(a.recent) - Number(b.recent)
    || Number(a.seen) - Number(b.seen) || a.lastSeen - b.lastSeen);
  const limit = Math.max(0, Math.min(groups.length, Math.floor(Number(count) || 0)));
  return groups.slice(0, limit).map(group => group.item);
}

/** Count attempted words, not mastered words or generated question formats. */
export function getWordCoverage(pool, attempts = []) {
  return coverage(wordGroups(pool, attempts));
}

/** Count attempted questions. Shared grammar topics do not imply mastery. */
export function getQuestionCoverage(pool, attempts = []) {
  return coverage(questionGroups(pool, attempts));
}

/**
 * Prefer unattempted words, then the least recently attempted. Questions from
 * the current/previous local lesson wait until other choices run out, even if
 * they were skipped. Ties are shuffled; no word appears twice within one set.
 */
export function selectWordEntries(pool, count, {attempts = [], recentQuestions = [], random = Math.random} = {}) {
  return select(wordGroups(pool, attempts, recentQuestions), count, random);
}

/** Select exact question IDs with the same recency rules as word practice. */
export function selectPracticeQuestions(pool, count, {attempts = [], recentQuestions = [], random = Math.random} = {}) {
  return select(questionGroups(pool, attempts, recentQuestions), count, random);
}

/** All counts come from the same answer ledger used by sync and mistake review. */
export function getCourseCoverage(pool, attempts = []) {
  const points = new Map();
  const groups = questionGroups(pool, attempts);
  for (const group of groups) {
    const point = group.item.point;
    if (!points.has(point)) points.set(point, {point, seen:0, total:0});
    const progress = points.get(point);
    progress.total++;
    if (group.seen) progress.seen++;
  }
  return {...coverage(groups), points:[...points.values()]};
}

/** Choose unseen questions first, spreading each round across grammar points. */
export function selectCourseQuestions(pool, count, {attempts = [], recentQuestions = []} = {}) {
  const groups = questionGroups(pool, attempts, recentQuestions);
  const chosen = [];
  const used = new Map();
  const limit = Math.max(0, Math.min(groups.length, Math.floor(Number(count) || 0)));
  for (const seen of [false, true]) {
    const tier = groups.filter(group => group.seen === seen);
    // Within a point, defer recent or interrupted questions and rotate older ones.
    const ranked = select(tier, tier.length, Math.random);
    const buckets = new Map();
    for (const question of ranked) {
      if (!buckets.has(question.point)) buckets.set(question.point, []);
      buckets.get(question.point).push(question);
    }
    while (buckets.size && chosen.length < limit) {
      const points = [...buckets.keys()];
      const lowest = Math.min(...points.map(point => used.get(point) || 0));
      const eligible = points.filter(point => (used.get(point) || 0) === lowest);
      const point = eligible[Math.floor(Math.random() * eligible.length)];
      const questions = buckets.get(point);
      chosen.push(questions.shift());
      used.set(point, lowest + 1);
      if (!questions.length) buckets.delete(point);
    }
    if (chosen.length === limit) break;
  }
  return chosen;
}
