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

Naming the records
------------------
When both inventories were taken with `--ids`, the comparison says **which**
records are gone, not only how many — the identifier of every record that
was there before and is not there now, and the ones that appeared. Without
the identifiers the comparison still reports the count and says where the
identifiers come from.

Saying what they were
---------------------
The identifier does not say what the record was. The snapshot does, and the
inventory of the snapshot — built by `db-inventory.py --snapshot` — carries a
label for each record (the number of the invoice, the name of the patient).
Point the comparison at it and the lost records are named in full:

    python3 db-inventory-compare.py --before before.json --after after.json \
                                    --snapshot-inventory snapshot.json

    LOST — this is a loss of data:
      Patient                            32 -> 31
          the record that is gone:
          cmxbv1xuq000001o3e6u33276  ·  PAT202600001 · Mariana · Exemplo
"""

import argparse
import json
import sys


def load(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def key_of(value):
    """The key of a row identity: the value itself, or the parts joined."""
    if isinstance(value, (list, tuple)):
        return "|".join(str(part) for part in value)
    return str(value)


def identities(inventory, table):
    """The identities of the rows of a table, or None when they were not recorded."""
    recorded = inventory.get("identifiers")
    if not recorded or table not in recorded:
        return None
    return recorded[table]


def labels_of(inventory):
    """The labels of the records, by table and by identity."""
    return inventory.get("labels") or {}


def show(values, labels, limit):
    """Prints the identifiers with their label, up to a limit."""
    shown = values[:limit]
    for value in shown:
        key = key_of(value)
        label = labels.get(key)
        print("      %s%s" % (key, "  ·  %s" % label if label else ""))
    if len(values) > limit:
        print("      ... and %d more" % (len(values) - limit))


def report(table, old_values, new_values, labels, limit):
    """The records that are gone from a table, and the ones that appeared."""
    new_keys = set(key_of(value) for value in new_values)
    old_keys = set(key_of(value) for value in old_values)

    missing = [value for value in old_values if key_of(value) not in new_keys]
    if missing:
        print("      %d record(s) are gone:" % len(missing) if len(missing) > 1 else "      the record that is gone:")
        show(missing, labels, limit)

    added = [value for value in new_values if key_of(value) not in old_keys]
    if added:
        print("      %d record(s) appeared:" % len(added) if len(added) > 1 else "      the record that appeared:")
        show(added, labels, limit)


def main():
    parser = argparse.ArgumentParser(description="Compares two inventories of the database.")
    parser.add_argument("--before", required=True, help="the inventory taken before")
    parser.add_argument("--after", required=True, help="the inventory taken after")
    parser.add_argument(
        "--snapshot-inventory",
        metavar="FILE",
        help="the inventory of a snapshot, to say what the lost records were",
    )
    parser.add_argument(
        "--max-ids",
        type=int,
        default=20,
        help="how many identifiers to print per table (default 20)",
    )
    args = parser.parse_args()

    before = load(args.before)
    after = load(args.after)

    snapshot = load(args.snapshot_inventory) if args.snapshot_inventory else None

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
            old_ids = identities(before, table)
            new_ids = identities(after, table)
            if old_ids is None or new_ids is None:
                print(
                    "      the identities are unknown: take both inventories with --ids to name them"
                )
                continue
            labels = {}
            if snapshot is not None:
                labels = labels_of(snapshot).get(table, {})
            report(table, old_ids, new_ids, labels, args.max_ids)
    else:
        print("no record was lost")

    if grown:
        print()
        print("changed (grew):")
        for table, old, new in grown:
            print("  %-34s %d -> %d" % (table, old, new))
            old_ids = identities(before, table)
            new_ids = identities(after, table)
            if old_ids is None or new_ids is None:
                continue
            labels = {}
            if snapshot is not None:
                labels = labels_of(snapshot).get(table, {})
            report(table, old_ids, new_ids, labels, args.max_ids)

    return 1 if lost else 0


if __name__ == "__main__":
    sys.exit(main())
