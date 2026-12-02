import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {VOCAB,KANJI} from '../assets/word-data.js';
import {GRAMMAR} from '../assets/grammar-data.js';
import {wordQuestion,hasKanji,supportsN3WordPractice} from '../assets/word-questions.js';
import {N3_WORD_FORMS} from '../assets/n3-word-forms.js';
import {normalize,validateQuestion} from '../assets/core.js';

const all=[...VOCAB,...KANJI];
assert.equal(new Set(all.map(x=>x.id)).size,all.length);
assert.equal(new Set(all.map(x=>x.word+'\0'+x.reading)).size,all.length);
for(const row of all) {
  for(const field of ['word','reading','meaning','example','translation']) assert(row[field]?.trim(),`${row.id}: ${field}`);
  assert.match(row.reading,/^[ぁ-ゖァ-ヺー]+$/u,row.word);
}
console.log('PASS Expanded banks have unique stable entries, readings and complete examples');

// Verify the released ID-to-word mapping, not just a count: existing synced
// answers must never silently become progress for a different word/question.
// SHA-256 of JSON.stringify exports from published source commit 97f511a.
// Frozen fingerprints work in CI's shallow checkout without fetching history.
for(const [bank,oldCount,fingerprint] of [
  [VOCAB,30,'449e6aaf0d50d6457be7cd2c46bb5d732196b25504af99d250ac793ec002b29c'],
  [KANJI,20,'3ef4a16842a46d1ebb0427569ffaa63913dfdce187a3bb312ca6094f0f67af4e'],
]) {
  const oldEntries=bank.filter(x=>Number(x.id.split('-').at(-1))<=oldCount);
  assert.equal(createHash('sha256').update(JSON.stringify(oldEntries)).digest('hex'),fingerprint);
}
console.log('PASS Previously published vocabulary and kanji IDs retain their exact content');

for(const [subject,bank] of [['vocab',VOCAB],['kanji',KANJI]]) for(const entry of bank) {
  for(const type of ['input','reading','meaning']) for(let run=0;run<4;run++) {
    const q=wordQuestion(entry,subject,type);validateQuestion(q);
    if(q.kind==='choice') {
      assert.equal(q.options.length,4,entry.word);
      if(q.id.endsWith('-reading')) {
        const valid=[entry.reading,...(entry.acceptedReadings||[])].map(normalize);
        assert.equal(q.options.filter(x=>valid.includes(normalize(x))).length,1,entry.word);
      }
    }
    if(subject==='vocab'&&!hasKanji(entry) && !(type==='reading' && supportsN3WordPractice(entry))) {
      assert(q.kind==='choice'&&q.id.endsWith('-meaning'),entry.word);
    }
  }
}
console.log('PASS Generated question formats are valid; kana-only vocabulary never asks learners to copy its reading');

const n3Words = VOCAB.filter(supportsN3WordPractice);
assert(n3Words.some(entry=>entry.word==='影響'));
assert(!n3Words.some(entry=>entry.word==='うっかり'));
for (const entry of n3Words) {
  const forms = N3_WORD_FORMS[entry.word];
  const word = forms?.word || entry.word;
  for (const type of ['reading','spelling']) {
    const q=wordQuestion(entry,'vocab',type);
    validateQuestion(q);
    const spelling = type==='spelling';
    const shown = spelling ? entry.reading : word;
    assert.equal(q.id,entry.id+'-'+type);
    assert.equal(q.kind,'choice');
    assert.equal(q.answer,spelling ? word : entry.reading);
    assert.equal(q.options.length,4);
    assert.equal(new Set(q.options.map(normalize)).size,4);
    assert(q.example.includes(word) && q.translation,entry.id);
    assert(q.context.includes('【'+shown+'】') && q.prompt.includes(shown),entry.id);
    assert(!q.context.includes(q.answer),`${q.id} reveals ${q.answer} in ${q.context}`);
    const alternatives = spelling ? [word,...(forms?.alternatives||[])] :
      [entry.reading,...(entry.acceptedReadings||[]),...(forms?.readings||[])];
    assert.equal(q.options.filter(option=>alternatives.map(normalize).includes(normalize(option))).length,1,q.id);
    const script = spelling ? /[\p{Script=Han}々]/u : /^[ぁ-ゖァ-ヺー]+$/u;
    assert(q.options.every(option=>script.test(option)),q.id);
  }
}
console.log('PASS N3 vocabulary offers both four-choice directions in context, with no answer or valid alternative leaked');

const give=VOCAB.find(x=>x.word==='与える');
for(let i=0;i<50;i++) {
  const q=wordQuestion({...give,meaningDistractor:'给予；提供'},'vocab','meaning');
  assert(!q.options.includes('给予；提供'));
}
console.log('PASS Distractors sharing a stated correct meaning are excluded');

assert.equal(new Set(GRAMMAR.map(q=>q.prompt)).size,GRAMMAR.length);
for(const q of GRAMMAR) {
  validateQuestion(q);
  assert(q.point && q.example && q.translation);
  for(const option of q.options) if(option!==q.answer) assert(q.distractorExplanations?.[option]?.length>5,q.id);
}
console.log('PASS Every grammar question has a distinct prompt, teaching and explanations for every wrong option');
