import {courseTopics} from './learned-n3-data.js';
import {courseTopics as lesson11} from './learned-n3-11.js';
import {courseTopics as lesson12} from './learned-n3-12.js';
import {courseTopics as lesson13} from './learned-n3-13.js';
import {courseTopics as lesson14} from './learned-n3-14.js';
import {courseTopics as lesson15} from './learned-n3-15.js';
import {courseTopics as lesson16} from './learned-n3-16.js';
import {courseTopics as lesson17} from './learned-n3-17.js';
import {courseTopics as lesson18} from './learned-n3-18.js';

// Register additional lesson files here. A point may recur in several lessons.
const lessons = [courseTopics, lesson11, lesson12, lesson13, lesson14, lesson15, lesson16, lesson17, lesson18];
export const LEARNED_N3 = lessons.flatMap(lesson => Object.entries(lesson).flatMap(([point, rows]) =>
  rows.map(([id, prompt, answer, wrong1, wrong2, wrong3, explanation, why1, why2, why3]) => ({
    id, prompt, answer, explanation, point,
    level:'N3', subject:'grammar', kind:'choice', topic:prompt.includes('（　）')?'语境填空':'句意理解',
    options:[answer, wrong1, wrong2, wrong3],
    distractorExplanations:{[wrong1]:why1, [wrong2]:why2, [wrong3]:why3},
    ...(prompt.includes('（　）') ? {example:prompt.replace('（　）', answer).replace(/〔[^〕]*〕/g,'').trim()} : {}),
  }))
));
