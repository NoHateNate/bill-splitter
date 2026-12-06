/**
 * Bill splits in integer minor units (cents, for currencies with two decimals).
 *
 * A percent rate is stored as thousandths of a percent: 15% is 15000 and
 * 8.875% is 8875. One charge is rounded half up. When a total does not divide
 * evenly, the leftover minor units are returned so the caller can show who
 * received them. Shares always add up to the total.
 */

export class SplitInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SplitInputError';
  }
}

const RATE_DIVISOR = 100_000;
const MAX_RATE = 100_000;
const MAX_PEOPLE = 100;

function assertMinor(value, label) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new SplitInputError(`${label} must be a non-negative integer in minor units`);
  }
}

function assertRate(value, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_RATE) {
    throw new SplitInputError(`${label} must be from 0 to 100 percent`);
  }
}

function assertMode(taxMode) {
  if (taxMode !== 'added' && taxMode !== 'included') {
    throw new SplitInputError('tax mode must be "added" or "included"');
  }
}

function assertPeople(people) {
  if (!Number.isSafeInteger(people) || people < 1 || people > MAX_PEOPLE) {
    throw new SplitInputError(`people must be an integer from 1 to ${MAX_PEOPLE}`);
  }
}

/**
 * Divide and round half up (away from zero). Exact for safe-integer inputs.
 */
export function divRoundHalfUp(numerator, denominator) {
  if (!Number.isSafeInteger(numerator) || !Number.isSafeInteger(denominator)) {
    throw new SplitInputError('division needs safe integer arguments');
  }
  if (denominator <= 0) {
    throw new SplitInputError('denominator must be positive');
  }
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  const negative = n < 0n;
  const abs = negative ? -n : n;
  const quotient = abs / d;
  const remainder = abs % d;
  const magnitude = remainder * 2n >= d ? quotient + 1n : quotient;
  const signed = negative ? -magnitude : magnitude;
  if (signed > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new SplitInputError('result is too large');
  }
  return Number(signed);
}

/** Apply a milli-percent rate to a minor-unit amount, rounded half up. */
export function applyRate(amountMinor, milliPercent) {
  assertMinor(amountMinor, 'amount');
  assertRate(milliPercent, 'rate');
  return divRoundHalfUp(amountMinor * milliPercent, RATE_DIVISOR);
}

function ceilDiv(numerator, denominator) {
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  const quotient = n / d;
  const remainder = n % d;
  return Number(remainder === 0n ? quotient : quotient + 1n);
}

/**
 * Split `amount` across `weights` by the largest-remainder method.
 * Leftover minor units go to the largest fractional parts. An exact tie goes
 * to the earlier weight. A zero amount yields zeros, even when every weight is 0.
 */
export function allocateProportionally(amount, weights) {
  assertMinor(amount, 'amount');
  if (!Array.isArray(weights) || weights.length < 1 || weights.length > MAX_PEOPLE) {
    throw new SplitInputError(`weights must be a list of 1 to ${MAX_PEOPLE} amounts`);
  }
  weights.forEach((weight) => assertMinor(weight, 'weight'));

  if (amount === 0) {
    return {
      shares: weights.map(() => 0),
      extraRecipients: [],
      tieBroken: false,
    };
  }

  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  if (!Number.isSafeInteger(totalWeight)) {
    throw new SplitInputError('weights total is too large');
  }
  if (totalWeight === 0) {
    throw new SplitInputError('cannot allocate a positive amount across zero weights');
  }

  const amountB = BigInt(amount);
  const totalB = BigInt(totalWeight);
  const rows = weights.map((weight, index) => {
    const product = amountB * BigInt(weight);
    return {
      index,
      floor: product / totalB,
      remainder: product % totalB,
    };
  });

  let floorSum = 0n;
  for (const row of rows) floorSum += row.floor;
  const leftover = amountB - floorSum;

  const ranked = [...rows].sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });

  const shares = rows.map((row) => Number(row.floor));
  const extraRecipients = [];
  const leftoverCount = Number(leftover);
  for (let i = 0; i < leftoverCount; i += 1) {
    const index = ranked[i].index;
    shares[index] += 1;
    extraRecipients.push(index);
  }
  extraRecipients.sort((a, b) => a - b);

  let tieBroken = false;
  if (leftoverCount > 0) {
    const lastAwarded = ranked[leftoverCount - 1];
    const next = ranked[leftoverCount];
    tieBroken = lastAwarded.remainder === next.remainder;
  }

  return { shares, extraRecipients, tieBroken };
}

function settle(baseMinor, taxMilliPercent, tipMilliPercent, taxMode) {
  if (taxMode === 'added') {
    const preTaxMinor = baseMinor;
    const taxMinor = applyRate(preTaxMinor, taxMilliPercent);
    const tipMinor = applyRate(preTaxMinor, tipMilliPercent);
    return {
      preTaxMinor,
      taxMinor,
      tipMinor,
      totalMinor: preTaxMinor + taxMinor + tipMinor,
    };
  }

  const preTaxMinor = taxMilliPercent === 0
    ? baseMinor
    : divRoundHalfUp(baseMinor * RATE_DIVISOR, RATE_DIVISOR + taxMilliPercent);
  const taxMinor = baseMinor - preTaxMinor;
  const tipMinor = applyRate(preTaxMinor, tipMilliPercent);
  return {
    preTaxMinor,
    taxMinor,
    tipMinor,
    totalMinor: preTaxMinor + taxMinor + tipMinor,
  };
}

/**
 * Even split.
 * `roundUp` raises every share to the next whole major unit (100 minor units
 * is one dollar). The extra minor units are added to the tip.
 * Without rounding, leftover minor units are added one at a time to the first
 * people in the list.
 */
export function computeEvenSplit({
  billMinor,
  taxMilliPercent,
  tipMilliPercent,
  taxMode,
  people,
  roundUp = false,
  minorPerMajor,
}) {
  assertMinor(billMinor, 'bill');
  assertRate(taxMilliPercent, 'tax');
  assertRate(tipMilliPercent, 'tip');
  assertMode(taxMode);
  assertPeople(people);

  const parts = settle(billMinor, taxMilliPercent, tipMilliPercent, taxMode);
  let { tipMinor, totalMinor } = parts;
  let roundUpExtraMinor = 0;
  let shares;
  let leftoverMinor = 0;

  if (roundUp) {
    if (!Number.isSafeInteger(minorPerMajor) || minorPerMajor < 1) {
      throw new SplitInputError('minorPerMajor must be a positive integer');
    }
    const denom = people * minorPerMajor;
    if (!Number.isSafeInteger(denom)) {
      throw new SplitInputError('round-up step is too large');
    }
    const share = ceilDiv(totalMinor, denom) * minorPerMajor;
    const newTotal = share * people;
    if (!Number.isSafeInteger(share) || !Number.isSafeInteger(newTotal)) {
      throw new SplitInputError('rounded total is too large');
    }
    roundUpExtraMinor = newTotal - totalMinor;
    tipMinor += roundUpExtraMinor;
    totalMinor = newTotal;
    shares = Array.from({ length: people }, () => share);
  } else {
    const totalB = BigInt(totalMinor);
    const peopleB = BigInt(people);
    const base = Number(totalB / peopleB);
    leftoverMinor = Number(totalB % peopleB);
    shares = Array.from({ length: people }, (_, index) => base + (index < leftoverMinor ? 1 : 0));
  }

  return {
    preTaxMinor: parts.preTaxMinor,
    taxMinor: parts.taxMinor,
    baseTipMinor: parts.tipMinor,
    tipMinor,
    roundUpExtraMinor,
    totalMinor,
    shares,
    leftoverMinor,
  };
}

/**
 * Uneven split. Each order is that person's pre-tax subtotal when tax is
 * added, or their tax-included amount when tax is already in the bill.
 * Tax and tip are shared in proportion to those amounts. In included mode the
 * extracted tax is allocated first so each subtotal plus tax share equals the
 * amount they ordered.
 */
export function computeUnevenSplit({
  orders,
  taxMilliPercent,
  tipMilliPercent,
  taxMode,
}) {
  if (!Array.isArray(orders) || orders.length < 1 || orders.length > MAX_PEOPLE) {
    throw new SplitInputError(`orders must be a list of 1 to ${MAX_PEOPLE} amounts`);
  }
  orders.forEach((order) => assertMinor(order, 'order'));
  assertRate(taxMilliPercent, 'tax');
  assertRate(tipMilliPercent, 'tip');
  assertMode(taxMode);

  const baseMinor = orders.reduce((sum, order) => sum + order, 0);
  if (!Number.isSafeInteger(baseMinor)) {
    throw new SplitInputError('orders total is too large');
  }

  const parts = settle(baseMinor, taxMilliPercent, tipMilliPercent, taxMode);
  const taxAllocation = allocateProportionally(parts.taxMinor, orders);
  const subtotals = taxMode === 'included'
    ? orders.map((order, index) => order - taxAllocation.shares[index])
    : orders.slice();
  const tipAllocation = allocateProportionally(parts.tipMinor, subtotals);

  const people = subtotals.map((subtotalMinor, index) => {
    const taxMinor = taxAllocation.shares[index];
    const personTip = tipAllocation.shares[index];
    return {
      subtotalMinor,
      taxMinor,
      tipMinor: personTip,
      totalMinor: subtotalMinor + taxMinor + personTip,
    };
  });

  return {
    preTaxMinor: parts.preTaxMinor,
    taxMinor: parts.taxMinor,
    tipMinor: parts.tipMinor,
    totalMinor: parts.totalMinor,
    people,
    taxLeftover: {
      extraRecipients: taxAllocation.extraRecipients,
      tieBroken: taxAllocation.tieBroken,
    },
    tipLeftover: {
      extraRecipients: tipAllocation.extraRecipients,
      tieBroken: tipAllocation.tieBroken,
    },
  };
}

/** Convert a plain non-negative decimal string to minor units, rounding half up. */
export function decimalToMinor(value, scale) {
  if (typeof value !== 'string' || !/^\d+(\.\d+)?$/.test(value)) {
    throw new SplitInputError('amount must be a non-negative decimal string');
  }
  if (!Number.isSafeInteger(scale) || scale < 0 || scale > 8) {
    throw new SplitInputError('scale must be an integer from 0 to 8');
  }
  const [whole, fraction = ''] = value.split('.');
  const kept = fraction.slice(0, scale).padEnd(scale, '0');
  const extra = fraction.slice(scale);
  let minor = BigInt(whole) * (10n ** BigInt(scale));
  if (kept !== '') minor += BigInt(kept);
  if (extra[0] >= '5') minor += 1n;
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new SplitInputError('amount is too large');
  }
  return Number(minor);
}

function stripEdgeSymbols(value, group, decimal) {
  const kept = (char) => {
    if (char >= '0' && char <= '9') return true;
    if (char === decimal) return true;
    return group !== '' && group.includes(char);
  };
  let start = 0;
  let end = value.length;
  while (start < end && !kept(value[start])) start += 1;
  while (end > start && !kept(value[end - 1])) end -= 1;
  return value.slice(start, end);
}

/**
 * Normalize typed input to a plain decimal string ("1234.5"), or null when it
 * is not a non-negative number. Grouping follows `group` / `decimal` from
 * Intl.NumberFormat formatToParts. A single non-grouping separator is also
 * accepted as a decimal mark ("1,5" where the locale uses a dot).
 */
export function normalizeDecimal(raw, separators = {}) {
  if (typeof raw !== 'string' || raw.includes('-')) return null;
  const group = typeof separators.group === 'string' ? separators.group : '';
  const decimal = typeof separators.decimal === 'string' && separators.decimal
    ? separators.decimal
    : '.';
  const compact = raw.trim().replace(/[\t\n\r \u00a0\u202f]/g, '');
  if (compact === '') return null;

  const body = stripEdgeSymbols(compact, group, decimal);
  if (body === '') return null;

  const withoutGroup = group ? body.split(group).join('') : body;
  const digitsOnly = withoutGroup.split(decimal).join('');
  if (!/^\d+$/.test(digitsOnly)) return null;

  let working = body;
  const decimalCount = decimal === '' ? 0 : working.split(decimal).length - 1;
  if (decimalCount > 1) return null;

  if (decimalCount === 1) {
    if (group) working = working.split(group).join('');
    if (working.split(decimal).length - 1 !== 1) return null;
    if (decimal !== '.') working = working.split(decimal).join('.');
  } else if (group && working.includes(group)) {
    const parts = working.split(group);
    if (parts.some((part) => part === '' || !/^\d+$/.test(part))) return null;
    const thousands = parts.slice(1).every((part) => part.length === 3)
      && parts[0].length >= 1
      && parts[0].length <= 3;
    const indian = parts.length >= 3
      && parts[parts.length - 1].length === 3
      && parts.slice(1, -1).every((part) => part.length === 2)
      && parts[0].length >= 1
      && parts[0].length <= 3;
    const singleDecimal = parts.length === 2 && parts[1].length > 0 && parts[1].length !== 3;
    if (singleDecimal) working = `${parts[0]}.${parts[1]}`;
    else if (thousands || indian) working = parts.join('');
    else return null;
  }

  if (working.startsWith('.')) working = `0${working}`;
  if (working.endsWith('.')) working = working.slice(0, -1);
  if (!/^\d+(\.\d+)?$/.test(working)) return null;
  return working;
}
