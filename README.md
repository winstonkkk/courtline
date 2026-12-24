# Courtline

Courtline is a bilingual web app for exploring sports programmes in Hong Kong. Search 556 activities across 10 sports centres, compare fees and timetables, and see which venues are close to home. The listings come from a snapshot of government open data. Bookings are simulated within the app.

![Venue search showing filtered sports centres in a list and on a map](docs/screenshots/venues-map.jpg)

## Run locally

Start MongoDB 8 on `127.0.0.1:27017`. With Node.js 18.17 installed, run these commands from the repository root.

```sh
npm ci
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). On first start, Courtline loads the bundled data into an empty database and creates these local demo accounts.

| Role | Username | Password |
| --- | --- | --- |
| User | `user1` or `user2` | `demo-user` |
| Admin | `admin` | `demo-admin` |

## Using Courtline

- **Find a class.** Choose a starting point and filter venues by district, distance or keyword. Open a venue to see its programmes, fees and weekly timetable.
- **Book a place.** Reserve a place and export the booking to your calendar. To see live updates, open the same programme as `user2` in a private window. When `user1` books or cancels, the remaining count changes in both windows.
- **Keep track of options.** Save favourite venues or use *For You* to find programmes that match your preferences. Each recommendation explains the match.
- **Manage the catalogue.** Sign in as an admin to view activity across venues and manage programmes, venues and users.

## How it works

The [importer](scripts/lib/preprocess.js) matches two LCSD datasets by English venue name. The programme feed contains 6,009 activities, of which 3,475 match a sports centre in the location dataset. The demo uses [10 selected centres](data/selected-venues.json), each in a different district.

The [React client](client/src) displays venues on a Leaflet map. The [Express API](server/routes) stores application data in MongoDB. When two users try to book the last place, the [booking handler](server/routes/events.js) checks and decrements the remaining count in one database operation. Server-Sent Events then update the open views.

[Architecture diagram](docs/screenshots/architecture.png) · [Data model](docs/screenshots/data-model.png)

## Development and testing

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development servers. |
| `npm test` | Run the unit and API tests with local MongoDB running. |
| `npm run import` | Reload the snapshot and clear bookings, likes, comments and favourites. |
| `npm run import -- --fresh` | Also reset accounts and sessions. |

Set `PORT` or `MONGODB_URI` to override the app defaults. The API tests use a separate database and drop it after the run. If you set `TEST_MONGODB_URI`, point it to a disposable database.

The [browser test guide](tests/e2e/README.txt) explains how to check booking updates, calendar exports and persistence after a restart.

## Credits

Created by Chun Yuk Kuang with AI assistance.

Programme and venue data come from the Leisure and Cultural Services Department via [DATA.GOV.HK](https://data.gov.hk). Map tiles use [OpenStreetMap](https://www.openstreetmap.org/copyright). Weather data comes from the Hong Kong Observatory. The Hanken Grotesk typeface is bundled under the SIL Open Font License.
