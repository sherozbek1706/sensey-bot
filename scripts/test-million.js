const assert = require('node:assert/strict');
const { apply, timeFor, deal, goal } = require('../public/million-rules');

assert.deepEqual([1,2,3,4,5,18,19,20,1000].map(timeFor), [3000,3000,2800,2800,2600,1400,1200,1200,1200]);
assert.equal(apply(101, {op:'×', value:15}), 151);
assert.equal(apply(34, {op:'÷', value:13}), 26);
assert.equal(apply(501, {op:'−', value:500}), 1);
assert.equal(apply(500, {op:'−', value:500}), 0);
assert.equal(apply(499, {op:'−', value:500}), -1);
assert.equal(apply(999999, {op:'+', value:1}), goal);

let seed = 12;
function random() {
  seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
  return seed / 4294967296;
}
const ops = new Set();
let risk = 0, fatal = 0;
for (const score of [1,2,3,10,99,100,501,8700,10000,63031,900001,999999]) {
  for (let turn = 1; turn <= 2000; turn++) {
    const pair = deal(score, turn, random);
    assert.equal(pair.length, 2);
    pair.forEach(card => ops.add(card.op));
    const [a,b] = pair.map(card => apply(score, card));
    assert(Number.isSafeInteger(a) && Number.isSafeInteger(b));
    assert.notEqual(a, b);
    assert(Math.max(a,b) > 0);
    if (Math.min(a,b) <= 0) fatal++;
    if (score > 10000 && Math.max(a,b) < score) risk++;
  }
}
assert.equal(ops.size, 4);
assert(risk > 0 && fatal > 0);
for (let game = 0; game < 200; game++) {
  let score = 100;
  for (let turn = 1; turn <= 300 && score < goal; turn++) {
    score = Math.max(...deal(score, turn, random).map(card => apply(score, card)));
  }
  assert(score >= goal);
}
console.log('Million: timing, arithmetic, 24,000 pairs and 200 runs passed');
