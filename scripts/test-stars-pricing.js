const assert = require('node:assert/strict');
const config = require('../src/config');
const fragment = require('../src/services/fragmentService');

config.currency.usdToUzsRate = 12500;
Object.assign(config.fragment, {
  starsSell50Uzs: 10000, starsBuy50Uzs: 9000,
  starsProfitMultiplier: 1.2, starsExtraFeeUzs: 500, tonToUzsRate: 0
});

function check(qty, sale, cost) {
  const result = fragment.calculateStarsPackagePricing(qty, 1);
  assert.equal(result.retailPrice, sale);
  assert.equal(result.wholesalePrice, cost);
  assert.equal(result.profit, sale - cost);
  assert.equal(result.priceTon, Number((qty * 0.015).toFixed(4)));
}

check(50, 10000, 9000);
check(75, 15000, 13500);
check(127, 25400, 22860);
config.fragment.starsSell50Uzs = 0;
check(50, 11300, 9000);
config.fragment.starsBuy50Uzs = 0;
check(50, 11800, 9375);
config.fragment.tonToUzsRate = 12000;
config.fragment.starsSell50Uzs = 10001;
check(75, 15002, 13500);
console.log('Stars pricing OK');
