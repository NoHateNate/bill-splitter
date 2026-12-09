# Bill splitter

A tip calculator and bill splitter that runs in the browser. No account, no tracking, and no build step.

Privacy: runs 100% in your browser. No account, no tracking, and your data never leaves your device. Anything saved is stored only in this browser.

## Live demo

https://nohatenate.github.io/bill-splitter/

Install it from that page with the browser's install control, or Add to Home Screen; after the first visit it also opens offline.

![Even split of an $84.50 bill with a 20% tip shared by 3 people](docs/even-split-desktop.png)

![Uneven split on a phone-width screen, with Person 1 and Person 2 paying for what they ordered](docs/uneven-split-mobile.png)

## What it does

- Splits a bill evenly, or by what each person ordered.
- Tip presets are 15%, 18%, 20%, 25%, and 30%, and you can type any other percent. The last tip percent is remembered in this browser.
- Tax can already be included in the bill, or added on top. The tip is calculated on the pre-tax amount.
- On an even split, each share can be rounded up to the next whole unit of currency. The extra is added to the tip.
- On an uneven split, each person pays their subtotal plus a proportional share of the tax and the tip.
- Amounts are calculated in minor units, so the shares add up to the total. Leftover units are assigned and shown.
- Results update as you type. Copy a plain-text summary of the breakdown.
- Numbers use the browser's locale. The currency picker defaults to USD.

## Run it locally

From this directory:

```bash
python3 -m http.server 8080
```

Open http://localhost:8080/

Use a local server. Opening `index.html` directly can block the page script.

## Tests

No install is required.

```bash
node --test
```

## Theme

The shared look lives in `theme.css`, `theme.js`, and `fonts/`. Those files are copied unchanged from [screenshot-search](https://github.com/NoHateNate/screenshot-search). This page's layout is in `styles.css`.

`fonts/inter-latin.woff2` is a Latin subset of Inter, licensed under the SIL Open Font License. The license text is [fonts/OFL.txt](fonts/OFL.txt).

## License

Released under the [MIT License](LICENSE). Copyright bill-splitter contributors.
