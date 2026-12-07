import {
  computeEvenSplit,
  computeUnevenSplit,
  decimalToMinor,
  normalizeDecimal,
} from './split.js';

const TIP_KEY = 'bill-splitter.tipMilliPercent';
const MAX_PEOPLE = 100;
const locale = navigator.language || 'en';
const separators = numberSeparators(locale);

const form = document.querySelector('#bill-form');
const currencySelect = document.querySelector('#currency');
const billField = document.querySelector('#bill-field');
const billInput = document.querySelector('#bill');
const billHint = document.querySelector('#bill-hint');
const billError = document.querySelector('#bill-error');
const unevenField = document.querySelector('#uneven-field');
const unevenHint = document.querySelector('#uneven-hint');
const peopleList = document.querySelector('#people-list');
const addButton = document.querySelector('#add-person');
const personTemplate = document.querySelector('#person-template');
const tipInput = document.querySelector('#tip');
const tipError = document.querySelector('#tip-error');
const taxInput = document.querySelector('#tax');
const taxError = document.querySelector('#tax-error');
const peopleField = document.querySelector('#people-field');
const peopleInput = document.querySelector('#people');
const peopleError = document.querySelector('#people-error');
const roundField = document.querySelector('#round-up-field');
const roundInput = document.querySelector('#round-up');
const roundLabel = document.querySelector('#round-up-label');
const summaryEl = document.querySelector('#result-summary');
const detailEl = document.querySelector('#result-detail');
const copyButton = document.querySelector('#copy-summary');
const copyStatus = document.querySelector('#copy-status');

let scale = 2;
let currency = 'USD';
let latestSummary = '';

function numberSeparators(forLocale) {
  const parts = new Intl.NumberFormat(forLocale).formatToParts(1234567.89);
  return {
    group: parts.find((part) => part.type === 'group')?.value ?? '',
    decimal: parts.find((part) => part.type === 'decimal')?.value ?? '.',
  };
}

function readScale(code) {
  try {
    const digits = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: code,
    }).resolvedOptions().maximumFractionDigits;
    if (Number.isInteger(digits) && digits >= 0 && digits <= 8) return digits;
  } catch {
    // An unknown code falls back to two decimal places.
  }
  return 2;
}

function formatMoney(minor) {
  const abs = Math.abs(Math.trunc(minor));
  const factor = 10 ** scale;
  const whole = Math.trunc(abs / factor);
  const fraction = abs % factor;
  const parts = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: scale,
    maximumFractionDigits: scale,
  }).formatToParts(whole);
  return parts.map((part) => {
    if (part.type === 'fraction' && scale > 0) {
      return String(fraction).padStart(scale, '0');
    }
    return part.value;
  }).join('');
}

function formatPercent(milli) {
  const text = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(milli / 1000);
  return `${text}%`;
}

function milliToInput(milli) {
  const whole = Math.trunc(milli / 1000);
  const fraction = milli % 1000;
  if (fraction === 0) return String(whole);
  const digits = String(fraction).padStart(3, '0').replace(/0+$/, '');
  return `${whole}${separators.decimal}${digits}`;
}

function loadTip() {
  try {
    const raw = localStorage.getItem(TIP_KEY);
    if (raw != null && /^\d+$/.test(raw)) {
      const value = Number(raw);
      if (value >= 0 && value <= 100_000) return value;
    }
  } catch {
    // Storage can be blocked. The default tip still works.
  }
  return 18_000;
}

function saveTip(milli) {
  try {
    localStorage.setItem(TIP_KEY, String(milli));
  } catch {
    // Ignore quota and privacy-mode failures.
  }
}

function readMoney(raw) {
  if (raw.trim() === '') return { empty: true };
  const normalized = normalizeDecimal(raw, separators);
  if (normalized == null) return { error: 'Enter a number, 0 or greater.' };
  try {
    const minor = decimalToMinor(normalized, scale);
    const max = 1_000_000 * (10 ** scale);
    if (minor > max) return { error: 'Enter an amount up to 1,000,000.' };
    return { minor };
  } catch {
    return { error: 'That amount is too large.' };
  }
}

function readPercent(raw) {
  if (raw.trim() === '') return { empty: true };
  const normalized = normalizeDecimal(raw, separators);
  if (normalized == null) return { error: 'Enter a percent from 0 to 100.' };
  try {
    const milliPercent = decimalToMinor(normalized, 3);
    if (milliPercent > 100_000) return { error: 'Enter a percent from 0 to 100.' };
    return { milliPercent };
  } catch {
    return { error: 'Enter a percent from 0 to 100.' };
  }
}

function readCount(raw) {
  const trimmed = raw.trim();
  if (trimmed === '') return { empty: true };
  if (!/^\d+$/.test(trimmed)) return { error: 'Enter a whole number from 1 to 100.' };
  const people = Number(trimmed);
  if (people < 1 || people > MAX_PEOPLE) {
    return { error: 'Enter a whole number from 1 to 100.' };
  }
  return { people };
}

function showError(errorEl, input, message) {
  if (!errorEl) return;
  if (message) {
    errorEl.hidden = false;
    errorEl.textContent = message;
    input?.setAttribute('aria-invalid', 'true');
  } else {
    errorEl.hidden = true;
    errorEl.textContent = '';
    input?.removeAttribute('aria-invalid');
  }
}

function setText(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function clearFallback() {
  document.querySelector('#copy-fallback')?.remove();
}

function checkedValue(name) {
  return form.querySelector(`input[name="${name}"]:checked`)?.value;
}

function syncMode() {
  const uneven = checkedValue('mode') === 'uneven';
  billField.hidden = uneven;
  peopleField.hidden = uneven;
  roundField.hidden = uneven;
  unevenField.hidden = !uneven;
  const included = checkedValue('tax-mode') === 'included';
  billHint.textContent = included
    ? 'Total already including tax, before tip.'
    : 'Pre-tax subtotal, before tip.';
  unevenHint.textContent = included
    ? 'Enter each price with tax included.'
    : 'Enter each pre-tax price.';
}

function syncCurrency() {
  currency = currencySelect.value || 'USD';
  scale = readScale(currency);
  const unit = currencySelect.selectedOptions[0]?.dataset.unit || 'unit';
  roundLabel.textContent = `Round each share up to the next whole ${unit}. The extra goes to the tip.`;
  const placeholder = scale === 0
    ? '0'
    : `0${separators.decimal}${'0'.repeat(scale)}`;
  billInput.placeholder = placeholder;
  peopleList.querySelectorAll('[data-field="amount"]').forEach((input) => {
    input.placeholder = placeholder;
  });
}

function renumber() {
  const rows = [...peopleList.querySelectorAll('.person')];
  rows.forEach((row, index) => {
    const number = index + 1;
    row.querySelector('[data-name-label]').textContent = `Name for person ${number}`;
    row.querySelector('[data-amount-label]').textContent = `Amount for person ${number}`;
    const name = row.querySelector('[data-field="name"]').value.trim();
    const error = row.querySelector('[data-error]');
    const amount = row.querySelector('[data-field="amount"]');
    const errorId = `person-${number}-error`;
    error.id = errorId;
    amount.setAttribute('aria-describedby', errorId);
    row.querySelector('[data-remove]').setAttribute(
      'aria-label',
      `Remove ${name || `person ${number}`}`,
    );
    row.querySelector('[data-remove]').disabled = rows.length === 1;
  });
  addButton.disabled = rows.length >= MAX_PEOPLE;
}

function readOrders() {
  return [...peopleList.querySelectorAll('.person')].map((row) => {
    const amountInput = row.querySelector('[data-field="amount"]');
    const nameInput = row.querySelector('[data-field="name"]');
    return {
      nameInput,
      amountInput,
      errorEl: row.querySelector('[data-error]'),
      name: nameInput.value,
      ...readMoney(amountInput.value),
    };
  });
}

function cleanName(raw, index) {
  const cleaned = String(raw)
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
  return cleaned || `Person ${index + 1}`;
}

function displayNames(names) {
  const counts = new Map();
  for (const name of names) counts.set(name, (counts.get(name) || 0) + 1);
  return names.map((name, index) => (
    counts.get(name) > 1 ? `${name} (person ${index + 1})` : name
  ));
}

function joinList(items) {
  if (items.length <= 1) return items[0] ?? '';
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function lineNodes(lines) {
  return lines.map((line) => {
    const row = el('div', line.total ? 'line total' : 'line');
    row.append(el('span', '', line.label), el('span', '', line.value));
    return row;
  });
}

function renderPrompt(message) {
  setText(summaryEl, message);
  detailEl.replaceChildren();
  latestSummary = '';
  copyButton.disabled = true;
}

function receiptLines(model) {
  const lines = [];
  const { math, taxMode, taxMilli, tipMilli, showTax } = model;
  if (taxMode === 'included' && showTax) {
    lines.push({
      label: 'Bill',
      value: formatMoney(math.preTaxMinor + math.taxMinor),
    });
    lines.push({ label: 'Pre-tax', value: formatMoney(math.preTaxMinor) });
  } else {
    lines.push({ label: 'Subtotal', value: formatMoney(math.preTaxMinor) });
  }
  if (showTax) {
    const where = taxMode === 'included' ? 'included in the bill' : 'added on top';
    lines.push({
      label: `Tax (${formatPercent(taxMilli)}, ${where})`,
      value: formatMoney(math.taxMinor),
    });
  }
  lines.push({
    label: `Tip (${formatPercent(tipMilli)})`,
    value: formatMoney(math.tipMinor),
  });
  lines.push({ label: 'Total', value: formatMoney(math.totalMinor), total: true });
  return lines;
}

function evenLeftoverNote(model) {
  const { math, names } = model;
  if (math.leftoverMinor === 0) {
    return 'No leftover. The shares add up to the total.';
  }
  const higher = names.slice(0, math.leftoverMinor);
  const lower = names.slice(math.leftoverMinor);
  const verb = higher.length === 1 ? 'pays' : 'pay';
  return `${joinList(higher)} ${verb} ${formatMoney(1)} more than ${joinList(lower)}, so the shares add up to the total.`;
}

function leftoverPeopleNote(names, leftover, kind) {
  if (!leftover || leftover.extraRecipients.length === 0) return '';
  const who = leftover.extraRecipients.map((index) => names[index]);
  const verb = who.length === 1 ? 'gets' : 'get';
  let sentence = `${joinList(who)} ${verb} an extra ${formatMoney(1)} of the ${kind} (largest remainder).`;
  if (leftover.tieBroken) sentence += ' A tie goes to the earlier person.';
  return sentence;
}

function receiptNotes(model) {
  if (model.mode === 'even' && model.roundUp) {
    if (model.math.roundUpExtraMinor > 0) {
      return [
        `Includes ${formatMoney(model.math.roundUpExtraMinor)} added to the tip so each share rounds up to ${formatMoney(model.math.shares[0])}.`,
      ];
    }
    return [`Each share is already a whole ${model.unit}, so nothing extra was added to the tip.`];
  }
  if (model.mode === 'even') return [evenLeftoverNote(model)];

  const notes = [];
  const taxNote = leftoverPeopleNote(model.names, model.math.taxLeftover, 'tax');
  const tipNote = leftoverPeopleNote(model.names, model.math.tipLeftover, 'tip');
  if (taxNote) notes.push(taxNote);
  if (tipNote) notes.push(tipNote);
  if (notes.length === 0) notes.push('No leftover. The shares add up to the total.');
  return notes;
}

function spokenSummary(model) {
  const totalText = formatMoney(model.math.totalMinor);
  const count = model.names.length;
  let text;
  if (count > 6) {
    text = `Total ${totalText}, split across ${count} people. The breakdown is below.`;
  } else if (model.mode === 'even' && count === 1) {
    text = `Total ${totalText}.`;
  } else if (model.mode === 'even' && model.math.shares.every((share) => share === model.math.shares[0])) {
    text = `Total ${totalText}. Each of ${count} people pays ${formatMoney(model.math.shares[0])}.`;
  } else if (model.mode === 'even') {
    const parts = model.names.map((name, index) => `${name} pays ${formatMoney(model.math.shares[index])}`);
    text = `Total ${totalText}. ${parts.join('. ')}.`;
  } else {
    const parts = model.math.people.map((person, index) => (
      `${model.names[index]} pays ${formatMoney(person.totalMinor)}`
    ));
    text = `Total ${totalText}. ${parts.join('. ')}.`;
  }

  if (model.mode === 'even' && model.roundUp && model.math.roundUpExtraMinor > 0) {
    text += ` ${formatMoney(model.math.roundUpExtraMinor)} was added to the tip to round each share up.`;
  } else if (model.mode === 'even' && !model.roundUp && model.math.leftoverMinor > 0 && count <= 6) {
    text += ` ${evenLeftoverNote(model)}`;
  } else if (model.mode === 'uneven' && count <= 6) {
    const extra = receiptNotes(model).filter((note) => !note.startsWith('No leftover'));
    if (extra.length) text += ` ${extra.join(' ')}`;
  }
  return text;
}

function copyText(model, lines, notes) {
  const rows = [
    'Bill splitter',
    '',
    model.mode === 'even' ? 'Even split' : 'Uneven split',
    `Currency: ${model.currency}`,
    '',
    ...lines.map((line) => `${line.label}: ${line.value}`),
    '',
  ];
  if (model.mode === 'even') {
    model.names.forEach((name, index) => {
      rows.push(`${name}: ${formatMoney(model.math.shares[index])}`);
    });
  } else {
    model.math.people.forEach((person, index) => {
      const parts = [`subtotal ${formatMoney(person.subtotalMinor)}`];
      if (model.showTax) parts.push(`tax ${formatMoney(person.taxMinor)}`);
      parts.push(`tip ${formatMoney(person.tipMinor)}`);
      rows.push(`${model.names[index]}: ${parts.join(' + ')} = ${formatMoney(person.totalMinor)}`);
    });
  }
  if (notes.length) {
    rows.push('');
    rows.push(...notes);
  }
  return `${rows.join('\n')}\n`;
}

function shareNodes(model) {
  if (model.mode === 'uneven') {
    return model.math.people.map((person, index) => {
      const block = el('article', 'order');
      block.append(el('h3', '', model.names[index]));
      const parts = [{ label: 'Subtotal', value: formatMoney(person.subtotalMinor) }];
      if (model.showTax) parts.push({ label: 'Tax', value: formatMoney(person.taxMinor) });
      parts.push({ label: 'Tip', value: formatMoney(person.tipMinor) });
      block.append(...lineNodes(parts));
      block.append(el('p', 'pays', `Pays ${formatMoney(person.totalMinor)}`));
      return block;
    });
  }

  const shares = model.math.shares;
  const same = shares.every((share) => share === shares[0]);
  if (same) {
    const count = model.names.length;
    const text = count === 1
      ? `One person pays ${formatMoney(shares[0])}.`
      : `Each of ${count} people pays ${formatMoney(shares[0])}.`;
    return [el('p', 'equal-share', text)];
  }
  const list = el('ul', 'shares');
  model.names.forEach((name, index) => {
    const item = document.createElement('li');
    item.append(el('span', '', name), el('span', '', formatMoney(shares[index])));
    list.append(item);
  });
  return [list];
}

function showSplit(model) {
  const lines = receiptLines(model);
  const notes = receiptNotes(model);
  const nodes = [
    ...lineNodes(lines),
    ...shareNodes(model),
    ...notes.map((note) => el('p', 'note', note)),
  ];
  setText(summaryEl, spokenSummary(model));
  detailEl.replaceChildren(...nodes);
  latestSummary = copyText(model, lines, notes);
  copyButton.disabled = false;
}

function unitName() {
  return currencySelect.selectedOptions[0]?.dataset.unit || 'unit';
}

function recalculate() {
  setText(copyStatus, '');
  clearFallback();
  syncMode();
  syncCurrency();
  renumber();

  const mode = checkedValue('mode') === 'uneven' ? 'uneven' : 'even';
  const taxMode = checkedValue('tax-mode') === 'included' ? 'included' : 'added';
  const roundUp = roundInput.checked;
  const bill = readMoney(billInput.value);
  const tax = readPercent(taxInput.value);
  const tip = readPercent(tipInput.value);
  const people = readCount(peopleInput.value);
  const orders = readOrders();

  showError(billError, billInput, mode === 'even' && bill.error ? bill.error : '');
  showError(taxError, taxInput, tax.error || '');
  showError(tipError, tipInput, tip.error || (tip.empty ? 'Enter a tip percent.' : ''));
  showError(
    peopleError,
    peopleInput,
    mode === 'even' && (people.error || people.empty)
      ? (people.error || 'Enter how many people.')
      : '',
  );
  orders.forEach((order) => {
    showError(order.errorEl, order.amountInput, mode === 'uneven' && order.error ? order.error : '');
  });

  const activeTip = tip.error || tip.empty ? null : tip.milliPercent;
  document.querySelectorAll('[data-tip]').forEach((button) => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.tip) === activeTip));
  });
  if (activeTip != null) saveTip(activeTip);

  const invalid = Boolean(
    tax.error
    || tip.error
    || tip.empty
    || (mode === 'even' && (bill.error || people.error || people.empty))
    || (mode === 'uneven' && orders.some((order) => order.error)),
  );
  if (invalid) {
    renderPrompt('Fix the highlighted fields to see the split.');
    return;
  }
  if (mode === 'even' && bill.empty) {
    renderPrompt('Enter a bill amount.');
    return;
  }
  if (mode === 'uneven' && orders.some((order) => order.empty)) {
    renderPrompt('Enter an amount for each person.');
    return;
  }

  const taxMilli = tax.milliPercent ?? 0;
  const tipMilli = tip.milliPercent;
  let math;
  try {
    math = mode === 'even'
      ? computeEvenSplit({
        billMinor: bill.minor,
        taxMilliPercent: taxMilli,
        tipMilliPercent: tipMilli,
        taxMode,
        people: people.people,
        roundUp,
        minorPerMajor: 10 ** scale,
      })
      : computeUnevenSplit({
        orders: orders.map((order) => order.minor),
        taxMilliPercent: taxMilli,
        tipMilliPercent: tipMilli,
        taxMode,
      });
  } catch {
    renderPrompt('Those numbers could not be split.');
    return;
  }

  const rawNames = mode === 'even'
    ? Array.from({ length: people.people }, (_, index) => `Person ${index + 1}`)
    : orders.map((order, index) => cleanName(order.name, index));

  showSplit({
    mode,
    taxMode,
    taxMilli,
    tipMilli,
    roundUp: mode === 'even' && roundUp,
    showTax: taxMilli > 0 || math.taxMinor > 0,
    currency,
    unit: unitName(),
    names: displayNames(rawNames),
    math,
  });
}

async function writeClipboard(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the selection fallback.
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  } catch {
    return false;
  }
}

function addPerson() {
  if (peopleList.querySelectorAll('.person').length >= MAX_PEOPLE) return;
  const row = personTemplate.content.firstElementChild.cloneNode(true);
  peopleList.append(row);
  recalculate();
  row.querySelector('[data-field="name"]').focus();
}

function removePerson(row) {
  if (peopleList.querySelectorAll('.person').length <= 1) return;
  const focusTarget = row.nextElementSibling || row.previousElementSibling;
  row.remove();
  recalculate();
  focusTarget?.querySelector('[data-field="name"]')?.focus();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  recalculate();
});
form.addEventListener('input', recalculate);
form.addEventListener('change', recalculate);
addButton.addEventListener('click', addPerson);
peopleList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-remove]');
  if (!button || button.disabled) return;
  removePerson(button.closest('.person'));
});
document.querySelectorAll('[data-tip]').forEach((button) => {
  button.addEventListener('click', () => {
    tipInput.value = milliToInput(Number(button.dataset.tip));
    recalculate();
  });
});
copyButton.addEventListener('click', async () => {
  if (!latestSummary) return;
  const copied = await writeClipboard(latestSummary);
  if (copied) {
    setText(copyStatus, 'Summary copied.');
    clearFallback();
    return;
  }
  setText(copyStatus, 'Clipboard is not available. Select the summary below and copy it.');
  let fallback = document.querySelector('#copy-fallback');
  if (!fallback) {
    fallback = document.createElement('pre');
    fallback.id = 'copy-fallback';
    fallback.tabIndex = 0;
    copyStatus.after(fallback);
  }
  fallback.textContent = latestSummary;
  fallback.focus();
});
document.addEventListener('keydown', (event) => {
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
    if (!copyButton.disabled) {
      event.preventDefault();
      copyButton.click();
    }
  }
});

tipInput.value = milliToInput(loadTip());
peopleList.append(
  personTemplate.content.firstElementChild.cloneNode(true),
  personTemplate.content.firstElementChild.cloneNode(true),
);
recalculate();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
    // The calculator still runs if the worker cannot be installed.
  });
}
