import {courseTopics} from './learned-n3-data.js';

// Register additional lesson files here. A point may recur in several lessons.
const lessons = [courseTopics];
export const LEARNED_N3 = lessons.flatMap(lesson => Object.entries(lesson).flatMap(([point, rows]) =>
  rows.map(([id, prompt, answer, wrong1, wrong2, wrong3, explanation, why1, why2, why3]) => ({
    id, prompt, answer, explanation, point,
    level:'N3', subject:'grammar', kind:'choice', topic:prompt.includes('（　）')?'语境填空':'句意理解',
    options:[answer, wrong1, wrong2, wrong3],
    distractorExplanations:{[wrong1]:why1, [wrong2]:why2, [wrong3]:why3},
    ...(prompt.includes('（　）') ? {example:prompt.replace('（　）', answer).replace(/〔[^〕]*〕/g,'').trim()} : {}),
  }))
));
