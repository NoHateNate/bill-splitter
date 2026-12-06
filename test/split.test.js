import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SplitInputError,
  allocateProportionally,
  applyRate,
  computeEvenSplit,
  computeUnevenSplit,
  decimalToMinor,
  divRoundHalfUp,
  normalizeDecimal,
} from '../split.js';

const US = { group: ',', decimal: '.' };
const DE = { group: '.', decimal: ',' };

describe('divRoundHalfUp', () => {
  it('rounds a half away from zero', () => {
    assert.equal(divRoundHalfUp(1, 2), 1);
    assert.equal(divRoundHalfUp(5, 2), 3);
    assert.equal(divRoundHalfUp(2, 2), 1);
    assert.equal(divRoundHalfUp(1, 3), 0);
    assert.equal(divRoundHalfUp(-1, 2), -1);
  });
});

describe('applyRate', () => {
  it('applies whole percents exactly', () => {
    assert.equal(applyRate(10_000, 15_000), 1500);
    assert.equal(applyRate(10_000, 18_500), 1850);
    assert.equal(applyRate(5000, 10_000), 500);
    assert.equal(applyRate(4700, 18_000), 846);
    assert.equal(applyRate(4700, 20_000), 940);
  });

  it('rounds a half cent up and a smaller fraction down', () => {
    assert.equal(applyRate(1, 50_000), 1);
    assert.equal(applyRate(1, 49_999), 0);
    assert.equal(applyRate(3, 10_000), 0);
    assert.equal(applyRate(5, 10_000), 1);
  });

  it('applies a three-decimal tax rate', () => {
    assert.equal(applyRate(10_000, 8875), 888);
  });
});

describe('allocateProportionally', () => {
  it('splits an even amount with no leftover', () => {
    const result = allocateProportionally(30, [100, 100, 100]);
    assert.deepEqual(result.shares, [10, 10, 10]);
    assert.deepEqual(result.extraRecipients, []);
    assert.equal(result.tieBroken, false);
  });

  it('gives leftover units to the largest remainders', () => {
    const result = allocateProportionally(100, [1, 1, 1]);
    assert.deepEqual(result.shares, [34, 33, 33]);
    assert.deepEqual(result.extraRecipients, [0]);
    assert.equal(result.shares.reduce((sum, share) => sum + share, 0), 100);
  });

  it('breaks an exact remainder tie toward the earlier person', () => {
    const result = allocateProportionally(2, [1, 1, 1]);
    assert.deepEqual(result.shares, [1, 1, 0]);
    assert.deepEqual(result.extraRecipients, [0, 1]);
    assert.equal(result.tieBroken, true);
  });

  it('returns zeros for a zero amount even when every weight is zero', () => {
    const result = allocateProportionally(0, [0, 0]);
    assert.deepEqual(result.shares, [0, 0]);
    assert.deepEqual(result.extraRecipients, []);
  });

  it('refuses to spread a positive amount over zero weights', () => {
    assert.throws(
      () => allocateProportionally(5, [0, 0]),
      SplitInputError,
    );
  });
});

describe('computeEvenSplit', () => {
  it('adds tax on top and tips the pre-tax bill', () => {
    const result = computeEvenSplit({
      billMinor: 5000,
      taxMilliPercent: 10_000,
      tipMilliPercent: 20_000,
      taxMode: 'added',
      people: 2,
    });
    assert.equal(result.preTaxMinor, 5000);
    assert.equal(result.taxMinor, 500);
    assert.equal(result.baseTipMinor, 1000);
    assert.equal(result.tipMinor, 1000);
    assert.equal(result.totalMinor, 6500);
    assert.deepEqual(result.shares, [3250, 3250]);
    assert.equal(result.leftoverMinor, 0);
  });

  it('keeps included tax inside the bill and tips the pre-tax amount', () => {
    const result = computeEvenSplit({
      billMinor: 5500,
      taxMilliPercent: 10_000,
      tipMilliPercent: 20_000,
      taxMode: 'included',
      people: 2,
    });
    assert.equal(result.preTaxMinor, 5000);
    assert.equal(result.taxMinor, 500);
    assert.equal(result.tipMinor, 1000);
    assert.equal(result.totalMinor, 6500);
    assert.equal(result.preTaxMinor + result.taxMinor, 5500);
  });

  it('matches added and included modes when the tax rate is zero', () => {
    const shared = {
      billMinor: 4200,
      taxMilliPercent: 0,
      tipMilliPercent: 18_000,
      people: 2,
    };
    const added = computeEvenSplit({ ...shared, taxMode: 'added' });
    const included = computeEvenSplit({ ...shared, taxMode: 'included' });
    assert.deepEqual(added, included);
    assert.equal(added.taxMinor, 0);
    assert.equal(added.totalMinor, 4200 + added.tipMinor);
  });

  it('assigns leftover cents to the first people', () => {
    const result = computeEvenSplit({
      billMinor: 1000,
      taxMilliPercent: 0,
      tipMilliPercent: 0,
      taxMode: 'added',
      people: 3,
    });
    assert.deepEqual(result.shares, [334, 333, 333]);
    assert.equal(result.leftoverMinor, 1);
    assert.equal(result.shares.reduce((sum, share) => sum + share, 0), result.totalMinor);
  });

  it('splits a tipped bill that does not divide evenly', () => {
    const result = computeEvenSplit({
      billMinor: 4700,
      taxMilliPercent: 0,
      tipMilliPercent: 18_000,
      taxMode: 'added',
      people: 3,
    });
    assert.equal(result.tipMinor, 846);
    assert.equal(result.totalMinor, 5546);
    assert.deepEqual(result.shares, [1849, 1849, 1848]);
    assert.equal(result.leftoverMinor, 2);
  });

  it('adds round-up extra to the tip so every share is a whole dollar', () => {
    const result = computeEvenSplit({
      billMinor: 4700,
      taxMilliPercent: 0,
      tipMilliPercent: 18_000,
      taxMode: 'added',
      people: 3,
      roundUp: true,
      minorPerMajor: 100,
    });
    assert.deepEqual(result.shares, [1900, 1900, 1900]);
    assert.equal(result.roundUpExtraMinor, 154);
    assert.equal(result.baseTipMinor, 846);
    assert.equal(result.tipMinor, 1000);
    assert.equal(result.totalMinor, 5700);
    assert.equal(result.leftoverMinor, 0);
    assert.equal(result.preTaxMinor + result.taxMinor + result.tipMinor, result.totalMinor);
  });

  it('does not add extra when shares are already whole dollars', () => {
    const result = computeEvenSplit({
      billMinor: 6000,
      taxMilliPercent: 0,
      tipMilliPercent: 0,
      taxMode: 'added',
      people: 4,
      roundUp: true,
      minorPerMajor: 100,
    });
    assert.deepEqual(result.shares, [1500, 1500, 1500, 1500]);
    assert.equal(result.roundUpExtraMinor, 0);
    assert.equal(result.tipMinor, 0);
  });

  it('rounds up to the next whole yen when the major unit is 1', () => {
    const result = computeEvenSplit({
      billMinor: 10,
      taxMilliPercent: 0,
      tipMilliPercent: 0,
      taxMode: 'added',
      people: 3,
      roundUp: true,
      minorPerMajor: 1,
    });
    assert.deepEqual(result.shares, [4, 4, 4]);
    assert.equal(result.roundUpExtraMinor, 2);
    assert.equal(result.tipMinor, 2);
    assert.equal(result.totalMinor, 12);
  });

  it('keeps shares equal to the total across awkward bills', () => {
    for (let bill = 0; bill <= 500; bill += 7) {
      for (const people of [1, 2, 3, 7]) {
        for (const roundUp of [false, true]) {
          const result = computeEvenSplit({
            billMinor: bill,
            taxMilliPercent: 8875,
            tipMilliPercent: 18_000,
            taxMode: bill % 2 === 0 ? 'added' : 'included',
            people,
            roundUp,
            minorPerMajor: 100,
          });
          const shareSum = result.shares.reduce((sum, share) => sum + share, 0);
          assert.equal(shareSum, result.totalMinor);
          assert.equal(result.preTaxMinor + result.taxMinor + result.tipMinor, result.totalMinor);
          assert.equal(result.tipMinor, result.baseTipMinor + result.roundUpExtraMinor);
          assert.equal(result.shares.length, people);
          if (roundUp) {
            assert.ok(result.shares.every((share) => share % 100 === 0));
            assert.ok(result.shares.every((share) => share === result.shares[0]));
            assert.equal(result.leftoverMinor, 0);
          } else {
            assert.equal(result.roundUpExtraMinor, 0);
            const high = result.shares.filter((share) => share === result.shares[0]).length;
            assert.equal(result.leftoverMinor === 0 ? people : result.leftoverMinor, high);
          }
        }
      }
    }
  });

  it('rejects bad inputs', () => {
    const valid = {
      billMinor: 1000,
      taxMilliPercent: 0,
      tipMilliPercent: 0,
      taxMode: 'added',
      people: 2,
    };
    assert.throws(() => computeEvenSplit({ ...valid, billMinor: -1 }), SplitInputError);
    assert.throws(() => computeEvenSplit({ ...valid, billMinor: 1.5 }), SplitInputError);
    assert.throws(() => computeEvenSplit({ ...valid, people: 0 }), SplitInputError);
    assert.throws(() => computeEvenSplit({ ...valid, people: 101 }), SplitInputError);
    assert.throws(() => computeEvenSplit({ ...valid, taxMode: 'maybe' }), SplitInputError);
    assert.throws(() => computeEvenSplit({ ...valid, tipMilliPercent: 100_001 }), SplitInputError);
    assert.throws(() => computeEvenSplit({ ...valid, roundUp: true }), SplitInputError);
  });
});

describe('computeUnevenSplit', () => {
  it('charges each person their subtotal plus a proportional tax and tip', () => {
    const result = computeUnevenSplit({
      orders: [4000, 6000],
      taxMilliPercent: 10_000,
      tipMilliPercent: 20_000,
      taxMode: 'added',
    });
    assert.equal(result.preTaxMinor, 10_000);
    assert.equal(result.taxMinor, 1000);
    assert.equal(result.tipMinor, 2000);
    assert.equal(result.totalMinor, 13_000);
    assert.deepEqual(result.people, [
      { subtotalMinor: 4000, taxMinor: 400, tipMinor: 800, totalMinor: 5200 },
      { subtotalMinor: 6000, taxMinor: 600, tipMinor: 1200, totalMinor: 7800 },
    ]);
    assert.deepEqual(result.taxLeftover.extraRecipients, []);
    assert.deepEqual(result.tipLeftover.extraRecipients, []);
  });

  it('separates included tax back out of each order', () => {
    const result = computeUnevenSplit({
      orders: [1100, 2200],
      taxMilliPercent: 10_000,
      tipMilliPercent: 0,
      taxMode: 'included',
    });
    assert.equal(result.preTaxMinor, 3000);
    assert.equal(result.taxMinor, 300);
    assert.equal(result.totalMinor, 3300);
    assert.deepEqual(result.people, [
      { subtotalMinor: 1000, taxMinor: 100, tipMinor: 0, totalMinor: 1100 },
      { subtotalMinor: 2000, taxMinor: 200, tipMinor: 0, totalMinor: 2200 },
    ]);
  });

  it('shows which people receive a leftover tip cent', () => {
    const result = computeUnevenSplit({
      orders: [5, 1],
      taxMilliPercent: 0,
      tipMilliPercent: 16_667,
      taxMode: 'added',
    });
    assert.equal(result.tipMinor, 1);
    assert.equal(result.totalMinor, 7);
    assert.deepEqual(result.people.map((person) => person.tipMinor), [1, 0]);
    assert.deepEqual(result.people.map((person) => person.totalMinor), [6, 1]);
    assert.deepEqual(result.tipLeftover.extraRecipients, [0]);
    assert.equal(result.tipLeftover.tieBroken, false);
  });

  it('names both people when a remainder tie splits the leftover', () => {
    const result = computeUnevenSplit({
      orders: [1, 1, 1],
      taxMilliPercent: 0,
      tipMilliPercent: 50_000,
      taxMode: 'added',
    });
    assert.equal(result.tipMinor, 2);
    assert.deepEqual(result.people.map((person) => person.tipMinor), [1, 1, 0]);
    assert.deepEqual(result.tipLeftover.extraRecipients, [0, 1]);
    assert.equal(result.tipLeftover.tieBroken, true);
    assert.equal(
      result.people.reduce((sum, person) => sum + person.totalMinor, 0),
      result.totalMinor,
    );
  });

  it('keeps every uneven split adding up, including included tax', () => {
    for (let left = 0; left < 40; left += 1) {
      for (let right = 0; right < 40; right += 3) {
        for (const taxMode of ['added', 'included']) {
          const result = computeUnevenSplit({
            orders: [left, right, 7],
            taxMilliPercent: 8875,
            tipMilliPercent: 17_500,
            taxMode,
          });
          const paid = result.people.reduce((sum, person) => sum + person.totalMinor, 0);
          assert.equal(paid, result.totalMinor);
          assert.equal(result.preTaxMinor + result.taxMinor + result.tipMinor, result.totalMinor);
          const subtotal = result.people.reduce((sum, person) => sum + person.subtotalMinor, 0);
          const tax = result.people.reduce((sum, person) => sum + person.taxMinor, 0);
          const tip = result.people.reduce((sum, person) => sum + person.tipMinor, 0);
          assert.equal(subtotal, result.preTaxMinor);
          assert.equal(tax, result.taxMinor);
          assert.equal(tip, result.tipMinor);
          for (const person of result.people) {
            assert.ok(person.subtotalMinor >= 0);
            assert.equal(
              person.subtotalMinor + person.taxMinor + person.tipMinor,
              person.totalMinor,
            );
          }
          if (taxMode === 'included') {
            result.people.forEach((person, index) => {
              assert.equal(person.subtotalMinor + person.taxMinor, [left, right, 7][index]);
            });
          }
        }
      }
    }
  });

  it('rejects an empty order list', () => {
    assert.throws(
      () => computeUnevenSplit({
        orders: [],
        taxMilliPercent: 0,
        tipMilliPercent: 0,
        taxMode: 'added',
      }),
      SplitInputError,
    );
  });
});

describe('decimalToMinor', () => {
  it('scales and pads fraction digits', () => {
    assert.equal(decimalToMinor('10', 2), 1000);
    assert.equal(decimalToMinor('10.5', 2), 1050);
    assert.equal(decimalToMinor('10.50', 2), 1050);
    assert.equal(decimalToMinor('0.5', 0), 1);
    assert.equal(decimalToMinor('8.875', 3), 8875);
    assert.equal(decimalToMinor('15', 3), 15_000);
    assert.equal(decimalToMinor('100', 3), 100_000);
  });

  it('rounds half up on extra digits', () => {
    assert.equal(decimalToMinor('1.005', 2), 101);
    assert.equal(decimalToMinor('1.004', 2), 100);
    assert.equal(decimalToMinor('1.995', 2), 200);
  });

  it('rejects values that are not a non-negative decimal', () => {
    assert.throws(() => decimalToMinor('-1', 2), SplitInputError);
    assert.throws(() => decimalToMinor('1.2.3', 2), SplitInputError);
    assert.throws(() => decimalToMinor('', 2), SplitInputError);
    assert.throws(() => decimalToMinor('10', -1), SplitInputError);
  });
});

describe('normalizeDecimal', () => {
  it('parses US grouping and decimals', () => {
    assert.equal(normalizeDecimal('1234.56', US), '1234.56');
    assert.equal(normalizeDecimal('1,234.56', US), '1234.56');
    assert.equal(normalizeDecimal('1,234', US), '1234');
    assert.equal(normalizeDecimal('$1,234.56', US), '1234.56');
    assert.equal(normalizeDecimal('1,5', US), '1.5');
    assert.equal(normalizeDecimal('.5', US), '0.5');
    assert.equal(normalizeDecimal('10.', US), '10');
  });

  it('parses German grouping and a decimal comma', () => {
    assert.equal(normalizeDecimal('1.234,56', DE), '1234.56');
    assert.equal(normalizeDecimal('1234,56', DE), '1234.56');
    assert.equal(normalizeDecimal('1.234', DE), '1234');
    assert.equal(normalizeDecimal('1,5', DE), '1.5');
    assert.equal(normalizeDecimal('1.5', DE), '1.5');
  });

  it('parses Indian grouping', () => {
    assert.equal(normalizeDecimal('12,34,567.89', US), '1234567.89');
    assert.equal(normalizeDecimal('12,34,567', US), '1234567');
  });

  it('rejects junk, negatives, and empty text', () => {
    assert.equal(normalizeDecimal('', US), null);
    assert.equal(normalizeDecimal('   ', US), null);
    assert.equal(normalizeDecimal('abc', US), null);
    assert.equal(normalizeDecimal('-5', US), null);
    assert.equal(normalizeDecimal('1.2.3', US), null);
    assert.equal(normalizeDecimal('12,34,56', US), null);
  });
});
