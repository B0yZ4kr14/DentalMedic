#!/usr/bin/env python3
"""Compares two inventories of the database and says whether records were lost.

The inventory itself is written by `db-inventory.py`, on the host, before and
after a deployment. This script compares the two files — it can run on the
support station, away from the host:

    python3 db-inventory-compare.py --before /tmp/db-inventory-before.json \
                                    --after  /tmp/db-inventory-after.json

It prints the two totals and the difference, table by table, and exits 1 if
any table lost records. That exit code is the point: a deployment that drops
a record is not a deployment that succeeded with a warning, it is a
deployment that lost data, and a pipeline can stop on it.

A table that *grows* is reported too, but it does not fail the comparison:
the application may legitimately write during the deployment.
"""

import argparse
import json
import sys


def load(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def main():
    parser = argparse.ArgumentParser(description="Compares two inventories of the database.")
    parser.add_argument("--before", required=True, help="the inventory taken before")
    parser.add_argument("--after", required=True, help="the inventory taken after")
    args = parser.parse_args()

    before = load(args.before)
    after = load(args.after)

    old_counts = before.get("counts", {})
    new_counts = after.get("counts", {})

    lost = []
    grown = []
    for table in sorted(set(old_counts) | set(new_counts)):
        old = old_counts.get(table)
        new = new_counts.get(table)
        if old == new:
            continue
        if old is None:
            grown.append((table, 0, new))
        elif new is None:
            lost.append((table, old, 0))
        elif new < old:
            lost.append((table, old, new))
        else:
            grown.append((table, old, new))

    print("before: %d tables, %d records" % (before.get("tables", 0), before.get("rows_total", 0)))
    print("after:  %d tables, %d records" % (after.get("tables", 0), after.get("rows_total", 0)))
    print("difference: %+d records" % (after.get("rows_total", 0) - before.get("rows_total", 0)))
    print()

    if lost:
        print("LOST — this is a loss of data:")
        for table, old, new in lost:
            print("  %-34s %d -> %d" % (table, old, new))
    else:
        print("no record was lost")

    if grown:
        print()
        print("changed (grew):")
        for table, old, new in grown:
            print("  %-34s %d -> %d" % (table, old, new))

    return 1 if lost else 0


if __name__ == "__main__":
    sys.exit(main())
