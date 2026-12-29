# GPX heat map

**Live page:** <https://urbanworkbench.github.io/gpx-heatmap/>

Made for eBird patch birding, where a year of checklists along the same trails becomes one picture. Drop a GPX file exported from eBird, your phone or your watch and see every walk as a heat map: the paths you use most burn brightest.

Everything runs in the browser. There is no build step and no server, and the tracks are never uploaded — they are read, drawn and exported as a PNG entirely on your machine.

## What it does

- **Up to 10 GPX files at once**, drawn together as one heat layer so overlapping places add up.
- **Locations filter** — tracks whose description follows the eBird Assistant format (`eBird Checklist - date - location - N species`) are grouped by eBird location name and listed with checkboxes, search and Select all / none. Drop a full year of tracks and tick just your patch's hotspots; the heat map, totals and PNG follow the selection. Tracks without a location name sit under "Unnamed tracks", and files with no named locations hide the panel.
- **Privacy bubble** — hide (or scatter) track points within a chosen radius of a spot, such as home: place the bubble by typing latitude and longitude or with **Move on map**, set its size with the radius slider, and switch between **Hide circle** / **Show circle** to keep it out of or in the map preview and the PNG. Ticking *Scatter points inside the bubble* relocates them to repeatable random spots within the circle instead of hiding them.
- **Colour schemes** — Teal & gold, Magma, Viridis and Classic heat.
- **Background maps** — Dark canvas, Light canvas, Streets, Satellite, or None for a transparent PNG.
- **Heat layer controls** — radius, blur and intensity sliders, with live totals for tracks, points, distance and dates.
- **PNG download** — the current view rendered at up to 1600 px wide, with the basemap underneath and the tile credit drawn in. The export reproduces Leaflet.heat's grid and zoom weighting, so the image matches the on-screen preview.

## Getting your tracks out of eBird

eBird has no bulk track download for a patch, so the free [eBird Assistant](https://www.faintlake.com/eBird/extension/Enhancements/) add-on by Kent Fiala does the work ([Chrome Web Store](https://chromewebstore.google.com/detail/ebird-enhancements/odbgblofoimjkcmbjdlgpfefdehbpoae), also for Firefox and Edge):

1. Install the add-on. On any checklist, **Add-on settings** lets you choose GPX as the track download format.
2. Open [My Checklists](https://ebird.org/mychecklists) while signed in to eBird.
3. Set **Location** to your region and **Time period** to the year or months you want.
4. Choose **Add-ons → Download all GPS tracks**. The add-on only reads the checklists listed on the page, so click **Show all** first; if you have a lot of checklists, work through the pages one at a time and download a GPX from each.
5. Drop the GPX files here and tick the hotspots you want under **Locations**.

eBird only hands over tracks for checklists you own, leaves out flagged checklists, and the GPX holds coordinates only (no timestamps).

**Privacy:** if your tracks start at home they will show where you live, even where eBird hides a personal location on its public maps. Pan and zoom to frame the area you want before exporting, and check the image before sharing.

## Run it locally

Open `index.html` directly, or serve the folder:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

The basemap tiles come from Esri's public tile services, so the page needs an internet connection for the map background (the heat layer and PNG export with the transparent background work without one).

## How it works

- [Leaflet](https://leafletjs.com/) 1.9.4 and [Leaflet.heat](https://github.com/Leaflet/Leaflet.heat) 0.2.0 are vendored in `vendor/leaflet/`.
- GPX files are parsed with `DOMParser`; nothing is sent anywhere.
- The PNG export composes the view itself on a canvas: basemap tiles are fetched with CORS, the heat field is rebuilt the way Leaflet.heat draws it (points merged into grid cells of half the stamp radius, weights scaled by zoom against `maxZoom`, coloured through the selected palette), then both are drawn together with the tile credit.
- `index.html` is the page, `styles.css` all the styling, `app.js` the tool.
- `social-preview.png` is the repository's social preview card (1280 × 640).

## Related

- [Colophon](https://urbanworkbench.github.io/colophon/) — photo frames with EXIF data, another browser-only tool by the same author.
- Built for RevyBirdr, a wildlife photography and birding journal from Revelstoke, British Columbia.

## Licence and credits

MIT Licence — see [LICENSE](LICENSE).

Bundled third-party code keeps its own licences: Leaflet (BSD-2-Clause, © Vladimir Agafonkin, CloudMade) and Leaflet.heat / simpleheat (MIT, © Vladimir Agafonkin). Basemap tiles © Esri and contributors (Esri, HERE, Garmin, Maxar, Earthstar Geographics, © OpenStreetMap contributors); their use is subject to Esri's terms and the tile credit is drawn on every exported image that includes them.
