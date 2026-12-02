import {VOCAB, KANJI} from './word-data.js';
import {normalize, shuffle} from './core.js';
import {N3_WORD_FORMS} from './n3-word-forms.js';

export const hasKanji = entry => /[\u3400-\u9fff々]/u.test(entry.word);

// Some vocabulary entries normally have both a kana and a kanji spelling.
const writtenForm = entry => N3_WORD_FORMS[entry.word]?.word || entry.word;
export const supportsN3WordPractice = entry => entry.level === 'N3' && /[\u3400-\u9fff々]/u.test(writtenForm(entry));

function wordForms(entry) {
  const extra = N3_WORD_FORMS[entry.word];
  const word = writtenForm(entry);
  return {
    word, reading:entry.reading,
    spellings:new Set([word, ...(extra?.alternatives || [])]),
    readings:new Set([entry.reading, ...(entry.acceptedReadings || []), ...(extra?.readings || [])].map(normalize)),
    ending:word.match(/[ぁ-ゖ]+$/u)?.[0] || '',
  };
}

const n3Candidates = [...VOCAB, ...KANJI].filter(supportsN3WordPractice).map(wordForms);

// Rank real words by how few kana need to change. For inflected word classes,
// the kana already printed after the kanji should also fit the distractions.
function kanaDistance(a, b) {
  const row = Array.from({length:b.length + 1}, (_, i) => i);
  for (let i = 0; i < a.length; i++) {
    let diagonal = row[0];
    row[0] = i + 1;
    for (let j = 0; j < b.length; j++) {
      const above = row[j + 1];
      row[j + 1] = Math.min(diagonal + Number(a[i] !== b[j]), above + 1, row[j] + 1);
      diagonal = above;
    }
  }
  return row[b.length];
}

const n3Neighbors = new WeakMap();
function nearbyOptions(entry, form, type) {
  const cached = n3Neighbors.get(entry) || {};
  if (cached[type]) return cached[type];
  const spelling = type === 'spelling';
  const ranked = [];
  for (const other of n3Candidates) {
    // Another spelling or established reading of this word must never be marked wrong.
    if (form.spellings.has(other.word) || other.spellings.has(form.word)
        || [...form.readings].some(r => other.readings.has(r))) continue;
    let penalty = kanaDistance(form.reading, other.reading) * 4;
    if (form.ending && !other.reading.endsWith(form.ending)) penalty += 12;
    if (spelling) {
      penalty += Math.abs(form.word.length - other.word.length) * 2;
      if (Boolean(form.ending) !== Boolean(other.ending)) penalty += 12;
      if ([...form.word].some(c => /[\u3400-\u9fff]/u.test(c) && other.word.includes(c))) penalty -= 5;
    }
    ranked.push({value:spelling ? other.word : other.reading, penalty});
  }
  ranked.sort((a, b) => a.penalty - b.penalty);
  cached[type] = [...new Set(ranked.map(candidate => candidate.value))].slice(0, 6);
  n3Neighbors.set(entry, cached);
  return cached[type];
}

function n3WordQuestion(entry, type) {
  const form = wordForms(entry);
  const extra = N3_WORD_FORMS[entry.word];
  const example = extra?.example || entry.example;
  const spelling = type === 'spelling';
  const shown = spelling ? form.reading : form.word;
  const answer = spelling ? form.word : form.reading;
  const nearby = nearbyOptions(entry, form, type);
  const wrongs = [nearby[0], ...shuffle(nearby.slice(1)).slice(0, 2)];
  return {
    id:entry.id + '-' + type, subject:'vocab', level:entry.level, kind:'choice',
    topic:spelling ? '假名选汉字' : '汉字选读音',
    context:example.replaceAll(form.word, '【' + shown + '】'),
    prompt:spelling ? `「${shown}」を漢字でどう書きますか。` : `「${shown}」の読み方はどれですか。`,
    answer, options:shuffle([answer, ...wrongs]),
    explanation:`句中的「${form.word}」读作「${form.reading}」，意思是“${entry.meaning}”。`,
    example, translation:extra?.translation || entry.translation,
    point:`${form.word}【${form.reading}】 · ${entry.meaning}`,
  };
}

function kanaDistractor(reading, accepted=[]) {
  const changes=[['し','じ'],['じ','し'],['つ','っ'],['っ','つ'],['か','が'],['が','か'],['き','ぎ'],['ぎ','き'],['う','ゅう'],['ょ','よ'],['ゃ','や'],['え','い'],['お','う']];
  for(const [a,b] of changes) if(reading.includes(a)) {
    const candidate=reading.replace(a,b);
    if(![reading,...accepted].some(x=>normalize(x)===normalize(candidate))) return candidate;
  }
  return reading.length>1?reading+'う':'あ'+reading;
}

// Exclude glosses sharing a stated meaning, such as “给予” and “给予；提供”.
// Contextual teaching meanings in the bank remain the source of truth.
const meaningParts = value => value.split(/[；;，,、（）()]/u).map(x=>x.trim()).filter(Boolean);
// These concepts can be equally defensible translations despite different
// Chinese wording. They can contrast in reading questions, not meaning choices.
const relatedMeanings = [
  ['希望','望む','期待'], ['確認','確かめる'], ['比較','比べる'],
  ['成長','育つ','発達'], ['受け取り','受け取る'], ['配達','届ける','届く'],
  ['苦しい','つらい'], ['うっかり','つい'], ['丁寧','真剣','きちんと'],
  ['支える','支持'], ['継続','続ける'], ['記憶','思い出す'],
];
function overlapsMeaning(a,b) {
  const left=meaningParts(a),right=meaningParts(b);
  return left.some(x=>right.some(y=>x===y || (Math.min(x.length,y.length)>=2 && (x.includes(y)||y.includes(x)))));
}

export function wordQuestion(entry, subject, requestedType) {
  if (subject === 'vocab' && supportsN3WordPractice(entry) && ['reading', 'spelling'].includes(requestedType)) {
    return n3WordQuestion(entry, requestedType);
  }
  // Asking the reading of “うっかり” would show its own answer in the prompt.
  const type=subject==='vocab' && !hasKanji(entry)?'meaning':requestedType;
  const pool=(subject==='kanji'?KANJI:VOCAB).filter(q=>q.id!==entry.id && q.level===entry.level
    && (type!=='meaning'||!relatedMeanings.some(group=>group.includes(entry.word)&&group.includes(q.word))));
  const explanation=`「${entry.word}」读作「${entry.reading}」，意思是“${entry.meaning}”。${entry.acceptedReadings?.length>1?'本词也接受：'+entry.acceptedReadings.join('、')+'。':''}`;
  const base={id:entry.id+'-'+type,subject,level:entry.level,topic:subject==='kanji'?'汉字词读音':'词汇积累',context:entry.example,explanation,example:entry.example,translation:entry.translation,point:`${entry.word}【${entry.reading}】 · ${entry.meaning}`};
  if(type==='input') return {...base,kind:'input',prompt:`请用假名写出「${entry.word}」的读音。`,answer:entry.reading,accepted:entry.acceptedReadings||[entry.reading]};
  const meaning=type==='meaning', answer=meaning?entry.meaning:entry.reading;
  const similar=meaning?entry.meaningDistractor:kanaDistractor(entry.reading,entry.acceptedReadings);
  const accepted=[entry.reading,...(entry.acceptedReadings||[])].map(normalize);
  const candidates=[similar,...shuffle(pool.map(x=>meaning?x.meaning:x.reading))].filter(Boolean)
    .filter(x=>meaning?!overlapsMeaning(x,answer):!accepted.includes(normalize(x)));
  const wrongs=[...new Set(candidates)].slice(0,3);
  return {...base,kind:'choice',prompt:meaning?`「${entry.word}」在句中是什么意思？`:`「${entry.word}」的正确读音是？`,answer,options:shuffle([answer,...wrongs])};
}
