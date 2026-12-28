const assert = require('node:assert/strict');
const { apply, timeFor, deal, goal, replay, sequence } = require('../public/million-rules');

assert.deepEqual([1,2,3,4,5,18,19,20,1000].map(timeFor), [3000,3000,2800,2800,2600,1400,1200,1200,1200]);
assert.equal(apply(101, {op:'×', value:15}), 151);
assert.equal(apply(34, {op:'÷', value:13}), 26);
assert.equal(apply(501, {op:'−', value:500}), 1);
assert.equal(apply(500, {op:'−', value:500}), 0);
assert.equal(apply(499, {op:'−', value:500}), -1);
assert.equal(apply(999999, {op:'+', value:1}), goal);

const random = sequence(12);
for (const moves of [null, '', '2', '11a', '0'.repeat(2049), [0, 1]]) {
  assert.equal(replay(1, moves), null);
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
  const play = sequence(game);
  let score = 100, moves = '', peak = score;
  for (let turn = 1; turn <= 300 && score < goal; turn++) {
    const results = deal(score, turn, play).map(card => apply(score, card));
    score = Math.max(...results);
    peak = Math.max(peak, score);
    moves += results.indexOf(score);
    assert.equal(replay(game, moves), peak);

  }
  assert(score >= goal);
  assert.equal(replay(game, moves + '0'), null);
}
console.log('Million: timing, arithmetic, 24,000 pairs and 200 runs passed');

const { audit, blockMs, spamReason } = require('../public/million-rules');
assert.equal(blockMs, 300000);
const series = (doors, gap) => [...doors].map((door, i) => [(i + 1) * gap, Number(door), 1]);
assert.equal(audit(series('0000', 230)).reason, 'fastDoor');
assert.equal(audit(series('1111111111', 700)).reason, 'sameDoor');
assert.equal(audit(series('01010101', 250)).reason, 'rapid');
assert.equal(audit(series('110010010101', 350)).reason, 'rapid');
const ignored = [[200, 0, 1], [230, 0, 0], [270, 0, 0], [290, 0, 0]];
assert.equal(spamReason(ignored), 'fastDoor');
assert.equal(audit(ignored).reason, 'fastDoor');
const exempt = { checkSpam: false };
assert.equal(audit(ignored, exempt).moves, '0');
for (const doors of ['0000', '1111111111', '01010101']) {
  assert.equal(audit(series(doors, 200), exempt).moves, doors);
}
assert.equal(audit(series('1111', 100), exempt), null);
assert.equal(audit([[200, 2, 1]], exempt), null);
assert.equal(audit(ignored.slice(0, 2)).moves, '0');
assert.equal(audit(series('0101110001011', 550)).moves, '0101110001011');
assert.equal(audit(series('1111111111', 1750)).moves, '1111111111');
assert.equal(audit(series('110', 220)).moves, '110');
assert.equal(audit(series('000000000', 500)).moves, '000000000');
for (const bad of [[], undefined, '01101', [[200, 2, 1]], [[0, 0, 1]], [[200, 0, 1], [180, 1, 1]]]) {
  assert.equal(audit(bad), null);
}
console.log('Million: spam detection, normal taps, ignored taps and invalid inputs passed');
