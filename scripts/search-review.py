"""Read Search Console CSV exports locally. No API calls, writes or indexing requests.

Run with Performance > Pages.csv or Queries.csv and Page indexing > Examples.csv
for each exclusion reason. Use matching date windows and filters for comparisons.
A URL outside the examples is not proof of indexing. Confirm priority pages in
URL Inspection, comparing Google's canonical and last crawl with the live page.
"""
import argparse
import csv
from pathlib import Path
from urllib.parse import urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("exports", nargs="+", type=Path)
parser.add_argument("--min-impressions", type=int, default=100)
parser.add_argument("--max-ctr", type=float, default=1, help="Percent")
args = parser.parse_args()
for path in args.exports:
    with path.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        columns = rows.fieldnames or []
        print(path.name)
        if {"Impressions", "Clicks"}.issubset(columns):
            candidates = []
            for row in rows:
                impressions, clicks = (int(row[k].replace(",", "")) for k in ("Impressions", "Clicks"))
                if impressions and impressions >= args.min_impressions:
                    ctr = 100 * clicks / impressions
                    if ctr <= args.max_ctr:
                        candidates.append((impressions, clicks, ctr, row[columns[0]]))
            for impressions, clicks, ctr, item in sorted(candidates, reverse=True):
                print(impressions, clicks, f"{ctr:.2f}%", item, sep="\t")
        elif "URL" in columns:
            for row in rows:
                url = urlsplit(row["URL"])
                if url.hostname == "ltxworkflow.com":
                    print(url.path, row.get("Last crawled", ""), sep="\t")
        else:
            parser.error("Use English Search Console CSV exports with Impressions and Clicks or URL.")
