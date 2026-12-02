"""Writes news.json: Commander-legal cards first printed in the last DAYS days, for the app's
"New cards worth a look" panel. Usage: python3 tools/news.py <scryfall oracle-cards .json or .jsonl.gz> [days=90]"""
import datetime, gzip, json, sys
SRC = sys.argv[1]; DAYS = int(sys.argv[2]) if len(sys.argv) > 2 else 90
today = datetime.date.today(); since = today - datetime.timedelta(days=DAYS)
def cards_in(path):
    with (gzip.open if path.endswith('.gz') else open)(path, 'rt', encoding='utf-8') as f:
        first = f.read(1); f.seek(0)
        if first == '[': yield from json.load(f)
        else:
            for line in f:
                if line.strip(): yield json.loads(line)
out = []
for c in cards_in(SRC):
    if c.get('legalities', {}).get('commander') != 'legal' or c.get('reprint') or c.get('digital'): continue
    if c.get('layout') in ('token', 'double_faced_token', 'art_series', 'emblem'): continue
    r = c.get('released_at') or ''
    if since.isoformat() <= r <= today.isoformat(): out.append([c['name'], r, c.get('set_name', '')])
out.sort(key=lambda x: (x[1], x[0]), reverse=True)
json.dump({'at': today.isoformat(), 'since': since.strftime('%b %-d, %Y'), 'cards': out}, open('news.json', 'w'), separators=(',', ':'))
print('news.json:', len(out), 'new cards since', since, file=sys.stderr)
