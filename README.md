# Detroit Vehicle Buying Agent

Local tool for ranking cars and trucks for sale under $3,150 within 100 miles of Metro Detroit.

## Run

```powershell
node server.js
```

Then open:

```text
http://localhost:5174
```

If a marketplace blocks automated search, open the source search link and paste listing rows into the import box. The same ranking model will score pasted Craigslist, Facebook Marketplace, or other listing text.

When the app says marketplace sources blocked automated access, the app is still working. The source sites refused the automated fetch, so use the visible source links as the data collection step and let the local paste ranking do the scoring.

## Saved data

Ranked listings are saved automatically after a successful search or paste ranking.

- Browser backup: localStorage
- Server backup: `data/saved-listings.json`

Reloading the page restores the last saved ranked listings. Use **Clear Saved** in the app when you intentionally want to wipe the saved vehicle list.
