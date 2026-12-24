"""
tests/e2e/test_e2e.py
End-to-end acceptance test for Courtline in real Google Chrome (Playwright).
It prints PASS or FAIL for each browser check.

Optional: the app does not need it. See tests/e2e/README.txt for how to run it
against a separate test database (never the demo data).
Usage: python3 tests/e2e/test_e2e.py [base_url, default http://localhost:3100]
Environment: E2E_TZ (browser time zone, default Asia/Hong_Kong),
CHROME_PATH (Chrome executable, default: installed Google Chrome),
E2E_OUT (folder for screenshots and report.json, default ./e2e-output).
"""
import os, re, sys, time, json
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo
import icalendar
from dateutil.rrule import rrulestr
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:3100'  # the test server of serve-test-db.mjs
TZ_ID = os.environ.get('E2E_TZ', 'Asia/Hong_Kong')
SHOTS = os.environ.get('E2E_OUT', 'e2e-output')
os.makedirs(SHOTS, exist_ok=True)
HK = ZoneInfo('Asia/Hong_Kong')
HDR = {'X-Requested-With': 'Courtline'}
results = []
console_errors = []

def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS ' if cond else 'FAIL ') + name + (f'  [{detail}]' if detail and not cond else ''), flush=True)

def watch(page, label):
    page.on('console', lambda m: console_errors.append(f'{label} [{m.type}] {m.text}') if m.type == 'error' else None)
    page.on('pageerror', lambda e: console_errors.append(f'{label} [pageerror] {e}'))

def login(page, user, pw, admin=False, expect_url=None):
    page.goto(BASE + '/login')
    if admin:
        page.get_by_role('button', name='Admin', exact=True).click()
    page.get_by_test_id('login-username').fill(user)
    page.get_by_test_id('login-password').fill(pw)
    page.get_by_test_id('login-submit').click()
    if expect_url:
        page.wait_for_url(expect_url, timeout=10000)

def set_range(page, testid, value):
    page.get_by_test_id(testid).evaluate(
        """(el, v) => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }""",
        value)

def places_num(text):
    """'3 of 30 places left' -> 3, 'Full' -> 0"""
    m = re.search(r'\d+', text)
    return int(m.group()) if m else 0

def ics_sessions(ics_text, summary=None):
    """Expand an .ics file as RFC 5545 defines it, independently of the app: icalendar
    reads the file and dateutil applies each RRULE in the time zone of its DTSTART (as
    calendar apps do), minus EXDATEs. Returns 'YYYY-MM-DD Day HH:MM' in Hong Kong time."""
    cal = icalendar.Calendar.from_ical(ics_text)
    found = []
    for ev in cal.walk('VEVENT'):
        if summary and summary not in str(ev.get('SUMMARY')):
            continue
        start = ev['DTSTART'].dt
        rule = ev.get('RRULE')
        dates = list(rrulestr(rule.to_ical().decode(), dtstart=start)) if rule else [start]
        skip = set()
        exd = ev.get('EXDATE')
        for item in (exd if isinstance(exd, list) else [exd] if exd is not None else []):
            skip.update(d.dt for d in item.dts)
        found += [d for d in dates if d not in skip]
    return [d.astimezone(HK).strftime('%Y-%m-%d %a %H:%M') for d in sorted(found)]

def expected_sessions(e):
    """The timetable worked out here, without the server: listed weekdays from start to end, minus no-class dates."""
    names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    d, end, out = date.fromisoformat(e['startDate']), date.fromisoformat(e['endDate']), []
    while d <= end:
        if (not e['days'] or names[d.weekday()] in e['days']) and d.isoformat() not in e['excludedDates']:
            out.append(f"{d.isoformat()} {names[d.weekday()]} {e['startTime']}")
        d += timedelta(days=1)
    return out

def find_event(page, slug, activity_no):
    data = page.request.get(f'{BASE}/api/venues/{slug}').json()
    return next(e for e in data['events'] if e.get('activityNo') == activity_no)

def table_names(page):
    return page.locator('[data-testid=venue-row] .cell-title').all_inner_texts()

def table_numbers(page, col):
    # col: 3 = distance, 4 = events (0-based td index)
    vals = page.locator(f'[data-testid=venue-row] td:nth-child({col + 1}) .metric').all_inner_texts()
    return [float(re.sub(r'[^0-9.]', '', v)) for v in vals]

with sync_playwright() as p:
    chrome = os.environ.get('CHROME_PATH')
    browser = p.chromium.launch(executable_path=chrome, args=['--no-sandbox']) if chrome else p.chromium.launch(channel='chrome')
    new_ctx = lambda **kw: browser.new_context(timezone_id=TZ_ID, **kw)
    print(f'Base {BASE}, browser time zone {TZ_ID}', flush=True)

    # ------------------------------------------------------------------ user1
    c1 = new_ctx(viewport={'width': 1440, 'height': 900}, accept_downloads=True)
    u1 = c1.new_page(); watch(u1, 'user1')

    u1.goto(BASE + '/venues/hong-kong-velodrome')
    u1.wait_for_url(re.compile(r'/login\?next='), timeout=8000)
    check('Unauthenticated deep link is redirected to /login', '/login' in u1.url)
    r = u1.request.get(BASE + '/api/venues')
    check('API data needs authentication (401)', r.status == 401, r.status)

    u1.get_by_test_id('login-username').fill('user1')
    u1.get_by_test_id('login-password').fill('wrong-password')
    u1.get_by_test_id('login-submit').click()
    expect(u1.get_by_test_id('login-error')).to_be_visible(timeout=5000)
    check('Wrong password shows an error', 'Incorrect' in u1.get_by_test_id('login-error').inner_text())

    u1.get_by_role('button', name='Admin', exact=True).click()
    u1.get_by_test_id('login-password').fill('demo-user')
    u1.get_by_test_id('login-submit').click()
    expect(u1.get_by_test_id('login-error')).to_contain_text('admin', timeout=5000)
    check('User account cannot sign in as Admin', True)

    u1.get_by_role('button', name='User', exact=True).click()
    u1.get_by_test_id('login-submit').click()
    u1.wait_for_url('**/venues/hong-kong-velodrome', timeout=10000)
    check('user signs in and returns to the requested page', u1.url.endswith('/venues/hong-kong-velodrome'))
    expect(u1.get_by_test_id('current-username')).to_have_text('user1')
    box = u1.get_by_test_id('user-chip').bounding_box()
    check('username shown in the top-right corner', box and box['x'] > 1000 and box['y'] < 64, box)

    # Venue page: map, details, comments
    expect(u1.get_by_test_id('venue-name')).to_have_text('Hong Kong Velodrome')
    expect(u1.locator('[data-testid=venue-map] .leaflet-container')).to_be_visible()
    check('single venue view has a map', u1.locator('[data-testid=venue-map] .vpin').count() == 1)
    details = u1.get_by_test_id('venue-details').inner_text()
    check('venue details (address, district, coordinates)', 'Po Hong Road' in details and 'Sai Kung' in details and '22.31308' in details)
    check('comments section present', u1.get_by_test_id('comments').is_visible())
    cards = u1.get_by_test_id('event-card')
    expect(cards.first).to_be_visible()
    first_card = cards.first.inner_text()
    check('Event shows presenter (LCSD)', 'Leisure and Cultural Services Department' in first_card)
    u1.screenshot(path=f'{SHOTS}/venue_page.png')

    # SPA navigation (no full page reload)
    u1.evaluate('window.__spaMarker = 42')
    u1.get_by_role('link', name='Venues', exact=True).first.click()
    u1.wait_for_url('**/venues')
    check('SPA: internal link does not reload the page', u1.evaluate('window.__spaMarker') == 42)
    expect(u1.get_by_test_id('venue-row')).to_have_count(10)
    check('table lists all 10 locations', u1.get_by_test_id('venue-row').count() == 10)
    check('Last updated time is displayed', 'HKT' in u1.get_by_test_id('data-last-updated').inner_text())

    # Sorting
    u1.get_by_test_id('sort-name').click()  # name already asc -> desc
    names_desc = table_names(u1)
    check('Sort by name (descending)', names_desc == sorted(names_desc, reverse=True), names_desc[:3])
    u1.get_by_test_id('sort-name').click()
    names_asc = table_names(u1)
    check('Sort by name (ascending)', names_asc == sorted(names_asc), names_asc[:3])
    u1.get_by_test_id('sort-distance').click()
    d = table_numbers(u1, 3)
    check('Sort by distance (ascending)', d == sorted(d), d)
    u1.get_by_test_id('sort-distance').click()
    d2 = table_numbers(u1, 3)
    check('Sort by distance (descending)', d2 == sorted(d2, reverse=True), d2)
    u1.get_by_test_id('sort-events').click()
    e = table_numbers(u1, 4)
    check('Sort by number of events (descending)', e == sorted(e, reverse=True), e)
    u1.get_by_test_id('sort-events').click()
    e2 = table_numbers(u1, 4)
    check('Sort by number of events (ascending)', e2 == sorted(e2), e2)
    check('Sort header exposes aria-sort', u1.locator('th[aria-sort="ascending"]').count() == 1)

    # Map with all locations and links
    check('map shows all 10 locations', u1.locator('[data-testid=explore-map] .vpin').count() == 10)
    u1.locator('[data-testid=explore-map] .leaflet-marker-icon.vpin-wrap').first.click()
    popup = u1.locator('.leaflet-popup-content')
    expect(popup).to_be_visible()
    check('Map marker popup links to the venue page', popup.get_by_role('link', name='Open venue').count() == 1)
    u1.keyboard.press('Escape')

    # Filters: keyword, area, distance (dynamic, no reload)
    u1.get_by_test_id('filter-keyword').fill('velodrome')
    expect(u1.get_by_test_id('venue-row')).to_have_count(1)
    check('Filter by keyword updates the table', u1.get_by_test_id('venue-row').count() == 1)
    check('Filter by keyword updates the map', u1.locator('[data-testid=explore-map] .vpin').count() == 1)
    u1.get_by_test_id('filter-keyword').fill('badminton')
    u1.wait_for_timeout(300)
    nb = u1.get_by_test_id('venue-row').count()
    check('Keyword also matches activities held at a venue (badminton)', 0 < nb <= 10, nb)
    u1.get_by_test_id('filter-keyword').fill('')
    u1.get_by_test_id('area-Sha Tin').click()
    expect(u1.get_by_test_id('venue-row')).to_have_count(1)
    check('Filter by area (district) updates table and map', u1.locator('[data-testid=explore-map] .vpin').count() == 1)
    u1.get_by_test_id('area-Sha Tin').click()
    set_range(u1, 'filter-distance', 6)  # 10 km
    u1.wait_for_timeout(400)
    dist = table_numbers(u1, 3)
    check('Filter by distance (within 10 km)', len(dist) > 0 and all(x <= 10 for x in dist) and len(dist) < 10, dist)
    check('Distance filter draws the reach ring on the map', u1.locator('path.reach-ring').count() == 1)
    check('Filters are reflected in the URL', 'within=10' in u1.url, u1.url)
    check('SPA: filtering did not reload the page', u1.evaluate('window.__spaMarker') == 42)
    u1.wait_for_timeout(800)
    u1.screenshot(path=f'{SHOTS}/explore_filtered.png')
    u1.get_by_test_id('clear-filters').click()
    expect(u1.get_by_test_id('venue-row')).to_have_count(10)

    # History: open venue, go back, go forward
    u1.locator('[data-testid=venue-row] .cell-title', has_text='Tai Po Hui Sports Centre').click()
    u1.wait_for_url('**/venues/tai-po-hui-sports-centre')
    u1.go_back()
    u1.wait_for_url(re.compile(r'/venues(\?.*)?$'))
    check('History: Back returns to the table', u1.get_by_test_id('venue-row').count() == 10)
    u1.go_forward()
    u1.wait_for_url('**/venues/tai-po-hui-sports-centre')
    check('History: Forward reopens the venue view', 'Tai Po Hui' in u1.get_by_test_id('venue-name').inner_text())
    u1.reload()
    expect(u1.get_by_test_id('venue-name')).to_have_text('Tai Po Hui Sports Centre', timeout=10000)
    check('Deep link survives a full page refresh', True)

    # ------------------------------------------------------------------ user2 (second browser)
    c2 = new_ctx(viewport={'width': 1280, 'height': 860})
    u2 = c2.new_page(); watch(u2, 'user2')
    login(u2, 'user2', 'demo-user', expect_url='**/venues')
    u2.goto(BASE + '/venues/tai-po-hui-sports-centre')
    expect(u2.get_by_test_id('venue-name')).to_have_text('Tai Po Hui Sports Centre')
    u2.wait_for_timeout(1200)

    # Comments, seen live by other user
    stamp = str(int(time.time()))
    text = f'E2E comment {stamp}: courts were quiet on Tuesday evening <b>not bold</b>'
    u1.get_by_test_id('comment-input').fill(text)
    u1.get_by_test_id('comment-submit').click()
    expect(u1.get_by_test_id('comment').first).to_contain_text(stamp, timeout=5000)
    check('user adds a comment', True)
    expect(u2.get_by_test_id('comment').first).to_contain_text(stamp, timeout=8000)
    check('Comment is seen by another user live (no reload)', True)
    check('HTML in comments is shown as text (XSS-safe)', u2.locator('[data-testid=comment] b').count() == 0 and '<b>' in u2.get_by_test_id('comment').first.inner_text())
    u2.reload()
    expect(u2.get_by_test_id('comment').first).to_contain_text(stamp)
    check('Comment persists after reload (stored in MongoDB)', True)

    # Likes, live
    u1.on('response', lambda r: print('   [net u1]', r.request.method, r.status, r.url) if '/like' in r.url else None)
    card1 = u1.get_by_test_id('event-card').first
    card2 = u2.get_by_test_id('event-card').first
    before = int(card2.get_by_test_id('like-count').inner_text())
    card1.get_by_test_id('like-button').click()
    expect(card1.get_by_test_id('like-button')).to_have_attribute('aria-pressed', 'true')
    expect(card2.get_by_test_id('like-count')).to_have_text(str(before + 1), timeout=8000)
    check('Extra: like updates the count for other users live', True)

    # Booking with places, live places update
    first_bookable = u1.locator('[data-testid=event-card]', has=u1.get_by_test_id('book-button')).first
    booked_dom_id = first_bookable.get_attribute('id')
    bookable = u1.locator('#' + booked_dom_id)
    title = bookable.locator('.ecard__title').inner_text()
    places_before = bookable.get_by_test_id('places-left').inner_text()
    bookable.get_by_test_id('book-button').click()
    expect(bookable.get_by_test_id('booked-state')).to_be_visible(timeout=5000)
    places_after = bookable.get_by_test_id('places-left').inner_text()
    check('Extra: booking reserves a place (places left decreases)', places_before != places_after, f'{places_before} -> {places_after}')
    u1.get_by_role('link', name='Bookings').first.click()
    expect(u1.get_by_test_id('booking')).to_have_count(1)
    check('Booking appears under My bookings', title in u1.get_by_test_id('booking').first.inner_text())
    with u1.expect_download() as dl:
        u1.get_by_test_id('ics-download').click()
    ics = open(dl.value.path(), encoding='utf-8').read()
    check('Extra: calendar export (.ics) contains the booked event', 'BEGIN:VCALENDAR' in ics and 'RRULE:FREQ=WEEKLY' in ics)
    booked_ev = u1.request.get(f"{BASE}/api/events/{booked_dom_id[6:]}").json()['event']
    got, want = ics_sessions(ics), expected_sessions(booked_ev)
    check('Calendar export: an independent iCalendar parser finds the daytime class on its real dates and times', got == want and len(got) > 0, f'{got[:3]} vs {want[:3]}')
    u1.screenshot(path=f'{SHOTS}/bookings.png')

    # Favourites
    u1.goto(BASE + '/venues/siu-lun-sports-centre')
    u1.get_by_test_id('favourite-toggle').click()
    expect(u1.get_by_test_id('favourite-toggle')).to_have_attribute('aria-pressed', 'true')
    u1.get_by_role('link', name=re.compile('^Favourites')).first.click()
    u1.wait_for_url('**/favourites')
    expect(u1.get_by_test_id('favourite-item')).to_have_count(1)
    check('favourite venue listed in its own view', 'Siu Lun' in u1.get_by_test_id('favourite-list').inner_text())
    u1.get_by_test_id('favourite-list').get_by_role('button').first.click()
    expect(u1.get_by_test_id('favourite-item')).to_have_count(0, timeout=5000)
    check('Favourite can be removed', True)

    # Recommendations form, and booking / like state on its cards (fix 3)
    u1.goto(BASE + '/for-you')
    u1.get_by_role('button', name='Dance', exact=True).click()
    u1.get_by_role('button', name='Sat', exact=True).click()
    u1.get_by_test_id('foryou-submit').click()
    box = u1.get_by_test_id('foryou-results')
    expect(box.get_by_test_id('event-card').first).to_be_visible(timeout=8000)
    check('Extra: recommendation form returns ranked matches with reasons', u1.locator('.reasons li').count() > 0)
    rec_id = box.locator('[data-testid=event-card]', has=u1.get_by_test_id('book-button')).first.get_attribute('id')
    rec = box.locator('#' + rec_id)
    rec_title = rec.locator('.ecard__title').inner_text()
    rec_venue = rec.locator('a[href^="/venues/"]').first.get_attribute('href').split('#')[0]
    left0 = places_num(rec.get_by_test_id('places-left').inner_text())
    rec.get_by_test_id('book-button').click()
    expect(rec.get_by_test_id('booked-state')).to_be_visible(timeout=5000)
    left1 = places_num(rec.get_by_test_id('places-left').inner_text())
    check('For You: booking turns the card into "Booked" at once, one place fewer', left1 == left0 - 1, f'{left0} -> {left1}')
    likes0 = int(rec.get_by_test_id('like-count').inner_text())
    rec.get_by_test_id('like-button').click()
    expect(rec.get_by_test_id('like-button')).to_have_attribute('aria-pressed', 'true')
    expect(rec.get_by_test_id('like-count')).to_have_text(str(likes0 + 1))
    check('For You: like icon and count update at once', True)
    u1.get_by_role('link', name='Bookings').first.click()
    expect(u1.get_by_test_id('booking')).to_have_count(2, timeout=6000)
    check('For You booking is listed under My bookings', any(rec_title in t for t in u1.get_by_test_id('booking').all_inner_texts()))
    u1.goto(f'{BASE}{rec_venue}#{rec_id}')
    expect(u1.locator('#' + rec_id).get_by_test_id('booked-state')).to_be_visible(timeout=8000)
    check('Venue page shows the same booking and places left', places_num(u1.locator('#' + rec_id).get_by_test_id('places-left').inner_text()) == left1)
    u1.goto(BASE + '/for-you')
    with u1.expect_response(lambda r: '/api/recommendations' in r.url and r.request.method == 'POST'):
        u1.get_by_test_id('foryou-submit').click()
    card_r = u1.get_by_test_id('foryou-results').locator('#' + rec_id)
    expect(card_r.get_by_test_id('booked-state')).to_be_visible(timeout=8000)
    check('A new recommendation run still shows it booked (state from the server)', places_num(card_r.get_by_test_id('places-left').inner_text()) == left1)
    u2.goto(f'{BASE}{rec_venue}#{rec_id}')
    card_b = u2.locator('#' + rec_id)
    expect(card_b.get_by_test_id('places-left')).to_be_visible(timeout=8000)
    check('Other user sees one place fewer and keeps their own (unbooked) state', places_num(card_b.get_by_test_id('places-left').inner_text()) == left1 and card_b.get_by_test_id('book-button').count() == 1)
    u2.wait_for_timeout(800)
    card_r.get_by_role('button', name='Cancel booking').click()
    u1.get_by_role('alertdialog').get_by_role('button', name='Cancel booking').click()
    expect(card_r.get_by_test_id('book-button')).to_be_visible(timeout=5000)
    check('Cancelling on the For You card frees the place again', places_num(card_r.get_by_test_id('places-left').inner_text()) == left0)
    expect(card_b.get_by_test_id('places-left')).to_have_text(re.compile(rf'^{left0} of'), timeout=8000)
    check('Other user sees the place come back live', True)

    # Calendar export of a 07:00 class (fix 4): CW261324FMG at Sheung Wan, Mon/Wed/Fri
    early = find_event(u1, 'sheung-wan-sports-centre', 'CW261324FMG')
    r = u1.request.post(f"{BASE}/api/events/{early['id']}/booking", headers=HDR)
    check('Booked the 07:00 class CW261324FMG', r.status == 201, r.status)
    u1.goto(BASE + '/bookings')
    with u1.expect_download() as dl:
        u1.get_by_test_id('ics-download').click()
    got = ics_sessions(open(dl.value.path(), encoding='utf-8').read(), summary='Fitness (Multi-gym)')
    check('Calendar export: CW261324FMG starts Fri 22, Mon 25, Wed 27 Jan 2027, all 07:00 HKT', got[:3] == ['2027-01-22 Fri 07:00', '2027-01-25 Mon 07:00', '2027-01-27 Wed 07:00'], got[:3])
    check('Calendar export: 5 and 8 Feb 2027 are skipped', len(got) > 3 and not any(x.startswith(('2027-02-05', '2027-02-08')) for x in got), got)
    check('Calendar export: every session of the 07:00 class matches the timetable', got == expected_sessions(early), f'{len(got)} vs {len(expected_sessions(early))}')
    u1.request.delete(f"{BASE}/api/events/{early['id']}/booking", headers=HDR)

    # Demo for the video: the last place of YTM261447BAD (Kwun Chung) between two users
    last = find_event(u1, 'kwun-chung-sports-centre', 'YTM261447BAD')
    check('Demo: YTM261447BAD starts with exactly 1 place left', last['placesLeft'] == 1, last['placesLeft'])
    demo_url = f"{BASE}/venues/kwun-chung-sports-centre#event-{last['id']}"
    u1.goto(demo_url); u2.goto(demo_url)
    da, db = u1.locator(f"#event-{last['id']}"), u2.locator(f"#event-{last['id']}")
    expect(da.get_by_test_id('book-button')).to_be_visible(timeout=8000)
    expect(db.get_by_test_id('book-button')).to_be_visible(timeout=8000)
    u2.wait_for_timeout(1000)  # let the live stream connect
    da.get_by_test_id('book-button').click()
    expect(da.get_by_test_id('booked-state')).to_be_visible(timeout=5000)
    expect(db.get_by_test_id('places-left')).to_have_text('Full', timeout=8000)
    check('Demo: after A books the last place, B sees "Full" live', db.get_by_test_id('book-button').count() == 0)
    da.get_by_role('button', name='Cancel booking').click()
    u1.get_by_role('alertdialog').get_by_role('button', name='Cancel booking').click()
    expect(db.get_by_test_id('places-left')).to_have_text(re.compile(r'^1 of'), timeout=8000)
    check('Demo: after A cancels, B sees the place come back and can book it', db.get_by_test_id('book-button').count() == 1)

    # Programmes page + trending
    u1.goto(BASE + '/programmes?sort=popular')
    expect(u1.get_by_test_id('programme-list')).to_be_visible()
    check('Programmes page lists events with venue links', u1.get_by_test_id('event-card').count() > 0)
    check('Trending shows the liked event', u1.get_by_test_id('trending').locator('.trending__item').count() >= 1)

    # Language + theme
    u1.get_by_role('button', name='Switch to Traditional Chinese').click()
    expect(u1.get_by_role('link', name='場地', exact=True).first).to_be_visible()
    check('Extra: interface switches to Traditional Chinese', u1.evaluate('document.documentElement.lang') == 'zh-HK')
    u1.get_by_role('button', name='Switch to English').click()
    u1.get_by_role('button', name=re.compile('^Theme')).click()
    u1.get_by_role('menuitemradio', name='Dark').click()
    check('Extra: dark theme switch', u1.evaluate("document.documentElement.getAttribute('data-theme')") == 'dark')
    u1.get_by_role('button', name=re.compile('^Theme')).click()
    u1.get_by_role('menuitemradio', name='Light').click()

    # Unknown route
    u1.goto(BASE + '/does-not-exist')
    expect(u1.get_by_role('heading', name='Page not found')).to_be_visible()
    check('Unknown URL shows a not-found view', True)

    # Venue page on phone, tablet and desktop widths (fix 2)
    state = c2.storage_state()
    for label, vp, mobile in [('phone', {'width': 390, 'height': 844}, True), ('tablet', {'width': 768, 'height': 1024}, True), ('desktop', {'width': 1440, 'height': 900}, False)]:
        cx = new_ctx(viewport=vp, storage_state=state, is_mobile=mobile, has_touch=mobile)
        pg = cx.new_page(); watch(pg, label)
        tile_refs = []
        pg.on('request', lambda r: tile_refs.append(r.headers.get('referer')) if 'tile.openstreetmap.org' in r.url else None)
        pg.goto(BASE + '/venues/hong-kong-velodrome')
        expect(pg.locator('[data-testid=venue-map] .leaflet-container')).to_be_visible(timeout=10000)
        pg.wait_for_timeout(1500)
        m = pg.evaluate("""() => {
          const box = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
          const seen = (sel) => { const r = box(sel); return !!r && r.width > 0 && r.height > 0 && r.left >= -1 && r.right <= innerWidth + 1; };
          return { map: box('[data-testid=venue-map]').width, grid: box('.venue-grid').width, main: box('.venue-grid__main').width,
                   scroll: document.documentElement.scrollWidth, inner: innerWidth,
                   zoom: seen('[data-testid=venue-map] .leaflet-control-zoom'), credit: seen('[data-testid=venue-map] .leaflet-control-attribution'),
                   pin: seen('[data-testid=venue-map] .vpin') };
        }""")
        wide = (m['grid'] - m['main'] > 300 and m['map'] >= 0.9 * m['main']) if label == 'desktop' else m['map'] >= m['grid'] - 2
        check(f'Venue map fills its column on {label} ({vp["width"]}px)', wide, m)
        check(f'No horizontal scrolling on {label}', m['scroll'] <= m['inner'], m)
        check(f'Map pin, zoom buttons and map credit visible on {label}', m['zoom'] and m['credit'] and m['pin'], m)
        # Loaded tiles must cover the whole map box (five sample points; tiles ignore pointer events,
        # so this is checked with their rectangles).
        covered = """(sel) => { const box = document.querySelector(sel).getBoundingClientRect();
          const tiles = [...document.querySelectorAll(sel + ' img.leaflet-tile')]
            .filter((i) => i.complete && i.naturalWidth > 0 && getComputedStyle(i).visibility !== 'hidden')
            .map((i) => i.getBoundingClientRect());
          return [[.2, .2], [.8, .2], [.5, .5], [.2, .8], [.8, .8]].every(([fx, fy]) => {
            const x = box.left + fx * box.width; const y = box.top + fy * box.height;
            return tiles.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom); }); }"""
        pg.wait_for_timeout(1000)
        check(f'Map tiles (roads and place names) fill the whole map on {label}', pg.evaluate(f"() => ({covered})('[data-testid=venue-map]')"))
        check(f'Tile requests send our origin as Referer (OpenStreetMap policy) on {label}', bool(tile_refs) and all(r == BASE + '/' for r in tile_refs), tile_refs[:2])
        pg.screenshot(path=f'{SHOTS}/venue_{label}.png')
        if label == 'phone':
            pg.goto(BASE + '/venues')
            pg.get_by_role('button', name='Map', exact=True).click()
            expect(pg.locator('[data-testid=explore-map] .vpin').first).to_be_visible(timeout=8000)
            pg.wait_for_timeout(2000)
            pins_inside = pg.evaluate("""() => { const b = document.querySelector('[data-testid=explore-map]').getBoundingClientRect();
              return [...document.querySelectorAll('[data-testid=explore-map] .vpin')].filter((p) => { const r = p.getBoundingClientRect();
                return r.left >= b.left && r.right <= b.right && r.top >= b.top && r.bottom <= b.bottom; }).length; }""")
            check('Phone: Venues "List" to "Map" shows tiles over the whole map and all 10 pins inside it', pg.evaluate(f"() => ({covered})('[data-testid=explore-map]')") and pins_inside == 10, pins_inside)
            pg.screenshot(path=f'{SHOTS}/venues_phone_map.png')
        cx.close()

    # ------------------------------------------------------------------ admin
    ca = new_ctx(viewport={'width': 1440, 'height': 900})
    ad = ca.new_page(); watch(ad, 'admin')
    login(ad, 'admin', 'demo-admin', admin=True, expect_url='**/admin')
    check('admin signs in (Admin mode) to the console', ad.url.endswith('/admin'))
    expect(ad.get_by_test_id('admin-stats')).to_be_visible()
    ad.screenshot(path=f'{SHOTS}/admin_overview.png')
    r = u1.request.get(BASE + '/api/admin/users')
    check('Normal user is refused by admin API (403)', r.status == 403, r.status)

    u1.goto(BASE + '/venues')
    stamp_before = u1.get_by_test_id('data-last-updated').inner_text()

    # Event CRUD
    ad.goto(BASE + '/admin/events')
    ad.get_by_test_id('new-event').click()
    ad.wait_for_url('**/admin/events/new')
    ad.get_by_test_id('save-event').click()
    expect(ad.locator('.drawer [role=alert]')).to_be_visible()
    check('Admin: invalid event form shows field errors', ad.locator('.drawer .field__error').count() >= 2)
    ad.get_by_test_id('event-title').fill(f'E2E Pickleball Taster {stamp}')
    ad.get_by_test_id('event-venue').select_option(label='Tai Po Hui Sports Centre')
    ad.locator('.drawer').get_by_label('Activity type').fill('Pickleball')
    ad.get_by_test_id('event-description').fill('Try pickleball with an LCSD coach. Paddles provided.')
    ad.get_by_test_id('event-start-date').fill('2026-12-19')
    ad.get_by_test_id('event-end-date').fill('2027-01-30')
    ad.locator('.drawer').get_by_role('button', name='Sat', exact=True).click()
    ad.get_by_test_id('save-event').click()
    ad.wait_for_url(re.compile(r'/admin/events(\?.*)?$'))
    ad.get_by_test_id('admin-event-search').fill(stamp)
    expect(ad.get_by_test_id('admin-events-table').locator('tbody tr')).to_have_count(1, timeout=6000)
    check('create event', True)
    expect(u1.get_by_test_id('data-last-updated')).not_to_have_text(stamp_before, timeout=8000)
    check('Last updated time changes after an admin edit (live)', True)
    check('Users get a live "Data updated" notice', u1.locator('.toast').filter(has_text='Data updated').count() >= 1)
    u1.goto(BASE + '/venues/tai-po-hui-sports-centre')
    u1.get_by_placeholder('Search these programmes').fill('Pickleball')
    expect(u1.get_by_test_id('venue-programmes')).to_contain_text(f'E2E Pickleball Taster {stamp}')
    check('Admin-created event visible to users (read)', True)

    ad.get_by_test_id('admin-events-table').locator('.cell-title').first.click()
    ad.wait_for_url(re.compile(r'/admin/events/[0-9a-f]{24}'))
    expect(ad.get_by_test_id('event-title')).to_have_value(re.compile('E2E Pickleball'))
    ad.get_by_test_id('event-title').fill(f'E2E Pickleball Night {stamp}')
    ad.get_by_test_id('save-event').click()
    ad.wait_for_url(re.compile(r'/admin/events(\?.*)?$'))
    expect(ad.get_by_test_id('admin-events-table')).to_contain_text(f'E2E Pickleball Night {stamp}')
    check('update event', True)
    ad.reload()
    expect(ad.get_by_test_id('admin-events-table')).to_contain_text(f'E2E Pickleball Night {stamp}', timeout=8000)
    check('Admin deep link with query survives refresh', True)
    ad.get_by_test_id('delete-event').first.click()
    ad.get_by_role('alertdialog').get_by_role('button', name='Delete').click()
    expect(ad.get_by_test_id('admin-events-table')).to_have_count(0, timeout=6000)
    check('delete event', True)

    # Editing only the title keeps every other field, including the no-class dates (fix 1)
    ad.get_by_test_id('admin-event-search').fill('CW260925TCS')
    rows = ad.get_by_test_id('admin-events-table').locator('tbody tr')
    expect(rows).to_have_count(1, timeout=6000)
    rows.first.locator('.cell-title').click()
    ad.wait_for_url(re.compile(r'/admin/events/[0-9a-f]{24}'))
    eid = re.search(r'/admin/events/([0-9a-f]{24})', ad.url).group(1)
    expect(ad.get_by_test_id('excluded-chip')).to_have_count(4, timeout=6000)
    before_e = ad.request.get(f'{BASE}/api/admin/events/{eid}').json()['event']
    ad.get_by_test_id('event-title').fill(before_e['title'] + ' (E2E)')
    with ad.expect_request(lambda r: r.method == 'PUT' and '/api/admin/events/' in r.url) as put:
        ad.get_by_test_id('save-event').click()
    sent = json.loads(put.value.post_data)
    check('Admin editor sends only the changed field', list(sent) == ['title'], sent)
    ad.wait_for_url(re.compile(r'/admin/events(\?.*)?$'))
    after_e = ad.request.get(f'{BASE}/api/admin/events/{eid}').json()['event']
    rest = lambda e: {k: v for k, v in e.items() if k not in ('title', 'updatedAt')}
    check('Admin: title-only edit of CW260925TCS keeps every other field', rest(after_e) == rest(before_e))
    check('Admin: its four no-class dates are still stored', after_e['excludedDates'] == ['2026-12-25', '2027-01-01', '2027-02-05', '2027-03-26'], after_e['excludedDates'])
    rows.first.locator('.cell-title').click()
    expect(ad.get_by_test_id('excluded-chip')).to_have_count(4, timeout=6000)
    check('Admin: the reopened editor still lists the four dates', True)
    ad.goto(BASE + '/admin/events')

    # A description built from the fields follows a fee change (CW261204BMS, HK$85 -> HK$100)
    ad.get_by_test_id('admin-event-search').fill('CW261204BMS')
    expect(rows).to_have_count(1, timeout=6000)
    rows.first.locator('.cell-title').click()
    ad.wait_for_url(re.compile(r'/admin/events/[0-9a-f]{24}'))
    bid = re.search(r'/admin/events/([0-9a-f]{24})', ad.url).group(1)
    ad.locator('.drawer').get_by_label('Fee (HK$)').fill('100')
    ad.get_by_test_id('save-event').click()
    ad.wait_for_url(re.compile(r'/admin/events(\?.*)?$'))
    u2.goto(f'{BASE}/venues/sheung-wan-sports-centre#event-{bid}')
    bcard = u2.locator(f'#event-{bid}')
    expect(bcard).to_contain_text('Fee: HK$100.', timeout=8000)
    check('Admin fee change: the card fee and its built description agree (HK$100, no HK$85 left)', 'HK$85' not in bcard.inner_text() and 'HK$100' in bcard.inner_text(), bcard.inner_text()[:200])
    ad.goto(BASE + '/admin/events')
    u2.goto(f'{BASE}/venues/sheung-wan-sports-centre#event-{eid}')
    exc = u2.locator(f'#event-{eid} .ecard__except')
    expect(exc).to_be_visible(timeout=8000)
    check('Users still see "Except 25 Dec, 1 Jan, 5 Feb, 26 Mar"', all(s in exc.inner_text() for s in ['25 Dec', '1 Jan', '5 Feb', '26 Mar']), exc.inner_text())

    # User CRUD
    ad.goto(BASE + '/admin/users')
    ad.get_by_test_id('new-user').click()
    ad.get_by_test_id('user-username').fill(f'e2e{stamp}')
    ad.get_by_test_id('user-password').fill('abc')
    ad.get_by_test_id('save-user').click()
    expect(ad.locator('.drawer .field__error')).to_be_visible()
    check('Admin: short password rejected', True)
    ad.get_by_test_id('user-password').fill('CourtDemo!')
    ad.get_by_test_id('save-user').click()
    expect(ad.get_by_test_id('admin-users-table')).to_contain_text(f'e2e{stamp}', timeout=6000)
    check('create user', True)
    c3 = new_ctx(); n = c3.new_page(); watch(n, 'newuser')
    login(n, f'e2e{stamp}', 'CourtDemo!', expect_url='**/venues')
    check('New user can sign in', n.url.endswith('/venues'))
    ad.get_by_test_id('user-row').filter(has_text=f'e2e{stamp}').locator('.cell-title').click()
    ad.get_by_test_id('user-username').fill(f'e2e{stamp}x')
    ad.get_by_test_id('user-password').fill('NewPassDemo')
    ad.get_by_test_id('save-user').click()
    expect(ad.get_by_test_id('admin-users-table')).to_contain_text(f'e2e{stamp}x', timeout=6000)
    check('update username and password', True)
    c4 = new_ctx(); m = c4.new_page(); watch(m, 'renamed')
    login(m, f'e2e{stamp}x', 'NewPassDemo', expect_url='**/venues')
    check('Renamed user signs in with the new password', m.url.endswith('/venues'))
    ad.get_by_test_id('user-row').filter(has_text=f'e2e{stamp}x').get_by_test_id('delete-user').click()
    ad.get_by_role('alertdialog').get_by_role('button', name='Delete').click()
    expect(ad.get_by_test_id('admin-users-table')).not_to_contain_text(f'e2e{stamp}x', timeout=6000)
    check('delete user', True)
    m.wait_for_url('**/login*', timeout=8000)
    check('Deleted user is signed out immediately (live)', '/login' in m.url)

    # Venue CRUD
    ad.goto(BASE + '/admin/venues')
    ad.get_by_test_id('new-venue').click()
    ad.get_by_test_id('venue-name-input').fill(f'E2E Test Arena {stamp}')
    ad.get_by_test_id('venue-district').select_option('Sha Tin')
    ad.get_by_test_id('venue-lat').fill('22.3800')
    ad.get_by_test_id('venue-lng').fill('114.1900')
    ad.get_by_test_id('save-venue').click()
    expect(ad.get_by_test_id('admin-venues-table')).to_contain_text(f'E2E Test Arena {stamp}', timeout=6000)
    u1.goto(BASE + '/venues')
    expect(u1.get_by_test_id('venue-row')).to_have_count(11, timeout=8000)
    check('Admin: create venue (users see 11 locations)', True)
    ad.get_by_test_id('admin-venues-table').locator('tr', has_text=f'E2E Test Arena {stamp}').get_by_test_id('delete-venue').click()
    ad.get_by_role('alertdialog').get_by_role('button', name='Delete').click()
    expect(u1.get_by_test_id('venue-row')).to_have_count(10, timeout=8000)
    check('Admin: delete venue (users back to 10, live)', True)

    # Logout
    ad.get_by_test_id('logout').click()
    ad.wait_for_url('**/login')
    check('admin logs out', '/login' in ad.url)
    u1.get_by_test_id('logout').click()
    u1.wait_for_url('**/login')
    u1.goto(BASE + '/favourites')
    u1.wait_for_url(re.compile(r'/login'))
    check('after logout, app content needs sign-in again', '/login' in u1.url)

    browser.close()

passed = sum(1 for r in results if r[1])
print(f'\n{passed}/{len(results)} checks passed')
print('Console errors:', len(console_errors))
for e in console_errors[:20]:
    print('  ', e)
json.dump({'base': BASE, 'timezone': TZ_ID, 'results': results, 'console_errors': console_errors}, open(os.path.join(SHOTS, 'report.json'), 'w'), indent=1)
sys.exit(0 if passed == len(results) else 1)
