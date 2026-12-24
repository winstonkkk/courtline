tests/e2e - optional end-to-end checks (the app does not need them)
===================================================================
test_e2e.py        Drives Google Chrome through the main workflows: sign-in,
                   table sorting, map, filters, venue page, comments,
                   favourites, likes, bookings, calendar export, For You,
                   admin CRUD, logout, browser history, phone / tablet /
                   desktop layouts, map tiles and the fixes of 8 Dec 2026.
                   Prints PASS or FAIL for every check.
serve-test-db.mjs  Imports the data fresh into the test database
                   "courtline_e2e" and starts a test server on port
                   3100. It refuses to use the demo database.
restart_check.py   Checks that a comment, a favourite and a booking survive
                   a restart with only "npm start" (see README.md). It uses
                   its own database "courtline_restart".

Requirements: Python 3.9 or later, Google Chrome, and
    pip install playwright icalendar python-dateutil

How to run (the same in PowerShell, CMD, macOS and Linux), in the project
folder, with MongoDB running:
  terminal 1:  node tests/e2e/serve-test-db.mjs
  terminal 2:  python tests/e2e/test_e2e.py http://localhost:3100
               python tests/e2e/restart_check.py
Start serve-test-db.mjs again (Ctrl+C, then the same command) before each
run of test_e2e.py: the test books, likes and comments, and expects the
original data.

Do not prepare a test database with "npm run import -- --fresh": if the
database setting is wrong, that resets the demo data. (A note on shells:
PowerShell sets a variable with  $env:MONGODB_URI='...'  while CMD uses
set MONGODB_URI=...  - the scripts above avoid this difference.)
