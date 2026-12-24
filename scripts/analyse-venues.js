/*
 * scripts/analyse-venues.js  (`npm run analyse`)
 * The helper we used to pick the 10 venues by hand: it joins the activity
 * feed to the GeoJSON by English name and prints every matched venue with its
 * district, number of activities and how complete its record is.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from '../server/config.js';
import { cleanOptional, cleanText, normaliseDistrict } from './lib/preprocess.js';

const activities = JSON.parse(await readFile(path.join(config.rawDataDir, 'activity-prog.json'), 'utf8'));
const geo = JSON.parse(await readFile(path.join(config.rawDataDir, 'sports-centres.geojson'), 'utf8'));
const selected = new Set(JSON.parse(await readFile(config.selectionFile, 'utf8')).venues);

const features = new Map(geo.features.map((f) => [cleanText(f.properties.NameEN), f.properties]));
const counts = new Map();
for (const a of activities) counts.set(cleanText(a.EN_VENUE), (counts.get(cleanText(a.EN_VENUE)) || 0) + 1);

const rows = [...counts.entries()]
  .filter(([name]) => features.has(name))
  .map(([name, n]) => {
    const p = features.get(name);
    const complete = ['OpeningHoursEN', 'TelephoneEN', 'EmailAddressEN'].filter((k) => cleanOptional(p[k])).length;
    return { name, n, district: normaliseDistrict(p.DistrictEN), complete };
  })
  .sort((a, b) => b.n - a.n);

console.log(`${activities.length} activities, ${counts.size} venue names in the feed, ${features.size} sports centres in the GeoJSON.`);
console.log(`${rows.length} venues match by English name. "*" marks the 10 we picked.\n`);
for (const r of rows) {
  console.log(`${selected.has(r.name) ? '*' : ' '} ${String(r.n).padStart(3)}  ${r.name.padEnd(46)} ${String(r.district).padEnd(20)} contact fields: ${r.complete}/3`);
}
