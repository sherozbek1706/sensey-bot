// All numbers represent local game points. Multipliers and divisors are stored in tenths.
const MillionRules = (() => {
  const goal = 1_000_000;
  const timeFor = round => Math.max(1200, 3000 - 200 * Math.floor((round - 1) / 2));
  function apply(score, { op, value }) {
    switch (op) {
      case '+': return score + value;
      case '−': return score - value;
      case '×': return Math.floor(score * value / 10);
      case '÷': return Math.floor(score * 10 / value);
    }
  }

  function deal(score, round, random = Math.random) {
    const pick = values => values[Math.floor(random() * values.length)];
    const late = score >= 10000;
    const factor = pick(late ? [14, 15, 16, 18, 20, 22, 25, 30] : [15, 20, 25, 30]);
    const divisor = pick(late ? [13, 15, 18, 20, 25, 30, 40] : [15, 20, 30]);
    const multiply = { op: '×', value: factor };
    const divide = { op: '÷', value: divisor };
    // Round to readable amounts near the break-even point for the other door.
    const step = 10 ** Math.max(0, Math.floor(Math.log10(score)) - 1);
    const amount = n => Math.max(1, Math.round(n / step)) * step;
    const near = pick(late ? [0.88, 0.94, 1.06, 1.12] : [0.6, 0.75, 1.25, 1.5]);
    const addition = { op: '+', value: amount(score * (factor / 10 - 1) * near) };
    const subtract = { op: '−', value: amount((score - apply(score, divide)) * near) };
    let pair;
    const roll = random();
    // Recovery rounds prevent long runs of forced losses.
    if (round <= 2 || round % 3 === 0) {
      pair = [multiply, addition];
    } else if (roll < (late ? 0.42 : 0.33)) {
      pair = [divide, subtract];
    } else if (roll < 0.74) {
      pair = [pick([multiply, addition]), { op: '−', value: amount(score * pick([0.5, 1, 1.2])) }];
    } else {
      pair = [addition, divide];
    }
    if (pair.every(card => apply(score, card) <= 0)) pair[0] = multiply;
    if (apply(score, pair[0]) === apply(score, pair[1])) pair[1].value += step;
    return random() < 0.5 ? pair : pair.reverse();
  }
  return { goal, timeFor, deal, apply };
})();
if (typeof module !== 'undefined') module.exports = MillionRules;
