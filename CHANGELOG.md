# Changelog

## v1.0.0

- Split a restaurant bill evenly, or by what each person ordered.
- Tip presets are 15%, 18%, 20%, 25%, and 30%, and any other percent can be typed. The last tip percent is remembered in the browser.
- Tax can be added on top or treated as already included. The tip is calculated on the pre-tax amount.
- An even split can round each share up to the next whole unit of currency. The extra is added to the tip.
- Amounts are calculated in minor units, so the shares add up to the total and any leftover is shown.
- Copy a plain-text summary. Numbers follow the browser locale, and the currency defaults to USD.
- Install the page from the browser. A service worker caches the app shell so it opens offline after the first visit.
- The calculation stays on the device. There is no account and no build step.
