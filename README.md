# Booking.com – Room Size Filter & Sort (m²)

Booking.com has no native room-size filter. This userscript adds one.

**Install:** [Greasy Fork](https://greasyfork.org/) *(link added once the script is published — see [Publishing](#publishing))* ·
[install directly from GitHub](https://raw.githubusercontent.com/OranShuster/booking-com-room-size-filter-sort/main/booking-room-size-filter-sort.user.js)

Requires a userscript manager: [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).

**Found a bug or want a feature?** [Open an issue](https://github.com/OranShuster/booking-com-room-size-filter-sort/issues) — the script's control bar links here too.

## What it does

**On a hotel page** (`booking.com/hotel/*`)

- Stamps every room type with a `📐 nn m²` badge.
- Adds a sticky bar above the room table with a **minimum m²** slider and **sort by size** (both directions).
- Room types with no published size are never hidden — only shown as `size n/a`.

**On search results** (`booking.com/searchresults*`)

- Fetches each hotel's page in the background (max 3 at a time) and annotates its card with the room-size range it offers.
- A floating panel lets you hide hotels whose largest room is below a minimum. **Scan all** forces every loaded card to be fetched instead of only the ones near the viewport.
- Booking's results list is React and re-renders constantly; the panel lives outside the React tree and badges are re-applied on a debounced tick, so nothing gets wiped.

## Development

The whole script is a single file: [`booking-room-size-filter-sort.user.js`](booking-room-size-filter-sort.user.js). No build step, no dependencies.

```sh
node --check booking-room-size-filter-sort.user.js   # syntax
node scripts/userscript.mjs check                    # metadata block sanity
node scripts/userscript.mjs version                  # current version
```

Point your userscript manager at the local file (Tampermonkey: *Settings → Allow access to file URLs*) to test edits without pushing.

## Publishing

Every push to `main` that touches the script publishes it to Greasy Fork. Two things make that work.

### 1. CI guarantees the version changes

Greasy Fork rejects a synced update unless `@version` **increases**. [`.github/workflows/publish.yml`](.github/workflows/publish.yml) therefore:

1. validates the script's syntax and metadata block;
2. compares `@version` against the previous commit and, if you didn't bump it yourself, bumps the patch digit and pushes that commit back to `main`;
3. tags `vX.Y.Z` and cuts a GitHub release with the `.user.js` attached;
4. optionally polls Greasy Fork to confirm the new version went live.

Bump `@version` (and the matching `const VERSION`) by hand for a minor or major release; CI leaves a hand-bumped version alone.

### 2. Greasy Fork is subscribed to the repo

This is a one-time manual setup — Greasy Fork has no publish API, it pulls from the repo when a webhook tells it to.

1. **Publish the script once**, by hand: [greasyfork.org/scripts/new](https://greasyfork.org/en/scripts/new), paste the contents of the `.user.js`.
2. **Set its sync URL.** On the script's page: *Admin → Sync* (or *Update code → Sync*), set the source to:
   ```
   https://raw.githubusercontent.com/OranShuster/booking-com-room-size-filter-sort/main/booking-room-size-filter-sort.user.js
   ```
   The URL must match this format exactly — that string is how Greasy Fork identifies which script a changed file belongs to.
3. **Get your webhook credentials** at [greasyfork.org/users/webhook-info](https://greasyfork.org/en/users/webhook-info): a payload URL (`https://greasyfork.org/users/<your-id>/webhook`) and a secret (click *Generate* if there isn't one yet).
4. **Add the webhook to this repo** — *Settings → Webhooks → Add webhook*, content type `application/json`, "Just the push event". Or from the CLI:
   ```sh
   gh api repos/OranShuster/booking-com-room-size-filter-sort/hooks -X POST \
     -f name=web -F active=true -f 'events[]=push' \
     -f config[url]='https://greasyfork.org/users/<your-id>/webhook' \
     -f config[content_type]=json \
     -f config[secret]='<your-secret>'
   ```
5. **Record the script id** so CI can verify publishes: *Settings → Secrets and variables → Actions → Variables*, add `GREASYFORK_SCRIPT_ID` = the number in your `greasyfork.org/scripts/<id>-...` URL. Optional; the publish works without it.

### Gotchas

- Greasy Fork's push handler looks only at files a commit **modified**, not files it **added**. The commit that first adds the script won't sync — the next commit that edits it will.
- A push that changes the script without changing `@version` gets rejected by Greasy Fork; the bump commit that CI pushes immediately after is what actually lands. That's expected, and why webhook deliveries can show one failed sync per manual push.
- Greasy Fork ignores `@downloadURL` / `@updateURL` for scripts it hosts and serves its own. They're kept in the metadata so direct-from-GitHub installs still auto-update.
- If a webhook delivery returns **403**, the secret in the repo webhook no longer matches the one on Greasy Fork — regenerate and update both.

## License

[MIT](LICENSE)
