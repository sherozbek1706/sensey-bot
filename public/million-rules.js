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

  // Same door sequence in the WebApp and during server-side replay.
  function sequence(seed) {
    let state = seed;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  }

  const blockMs = 5 * 60 * 1000;
  const inputLockMs = 170;
  // Each tap is [elapsed milliseconds, door, counted]. Include taps during input lock.
  function spamReason(taps, end = taps.length - 1) {
    const [now, door] = taps[end];
    let same = 1;
    for (let i = end - 1; i >= 0 && same < 10; i--) {
      if (taps[i][1] !== door || taps[i + 1][0] - taps[i][0] > 1500) break;
      same++;
    }
    if (same >= 4 && now - taps[end - 3][0] <= 750) return 'fastDoor';
    if (same >= 10) return 'sameDoor';
    if ((end >= 7 && now - taps[end - 7][0] <= 2000) ||
        (end >= 11 && now - taps[end - 11][0] <= 4000)) return 'rapid';
    return null;
  }

  function audit(taps, { checkSpam = true } = {}) {
    if (!Array.isArray(taps) || !taps.length || taps.length > 4096) return null;
    let moves = '', previous = 0, lastMove = 0;
    for (let i = 0; i < taps.length; i++) {
      const tap = taps[i];
      if (!Array.isArray(tap) || tap.length !== 3) return null;
      const [at, door, counted] = tap;
      if (!Number.isSafeInteger(at) || at < previous || at > 86400000 ||
          ![0, 1].includes(door) || ![0, 1].includes(counted)) return null;
      const reason = checkSpam && spamReason(taps, i);
      if (reason) return { reason };
      if (counted) {
        if (at - lastMove < inputLockMs - 1) return null;
        moves += door;
        lastMove = at;
      }
      previous = at;
    }
    return moves ? { moves, elapsed: previous } : null;
  }

  function replay(seed, moves) {
    if (typeof moves !== 'string' || !/^[01]{1,2048}$/.test(moves)) return null;
    const random = sequence(seed);
    let score = 100, peak = score;
    for (let i = 0; i < moves.length; i++) {
      if (score <= 0 || score >= goal) return null;
      score = apply(score, deal(score, i + 1, random)[moves[i]]);
      peak = Math.max(peak, score);
    }
    return peak;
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
  return { goal, timeFor, deal, apply, sequence, replay, inputLockMs, blockMs, spamReason, audit };
})();
if (typeof module !== 'undefined') module.exports = MillionRules;
