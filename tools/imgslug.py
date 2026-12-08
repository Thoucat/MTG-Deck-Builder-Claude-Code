"""File name of a card's image: must match imgSlug() in index.html."""
import re, unicodedata
def slug(key):
    k = unicodedata.normalize('NFD', key)
    k = ''.join(ch for ch in k if not unicodedata.combining(ch))
    return re.sub(r'[^a-z0-9]+', '-', k.lower()).strip('-') or 'card'
