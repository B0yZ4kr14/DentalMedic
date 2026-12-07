#!/usr/bin/env python3
"""Puts the lost records back, from the statements the snapshot inventory holds.

The inventory of a snapshot — built by `db-inventory.py --snapshot` — carries,
for every record the live database does not have, the complete statement that
inserts it. This script turns those statements into a file of SQL, and can
apply them to the live database:

    python3 db-restore.py --inventory /tmp/snapshot.json --output /tmp/restore.sql
    python3 db-restore.py --inventory /tmp/snapshot.json --output /tmp/restore.sql --apply

The first command only writes the file — nothing touches the database. The
second one asks the installation to take a snapshot before it writes anything
(the wrapper `dentalmedic backup` does it), and then applies the statements
one by one, saying what happened to each.

Running it twice is safe: a record that is already there is reported as
"already there" and the run goes on. A statement that fails for another
reason is reported and counted, and the run goes on as well — the operator
sees the summary at the end.

The statements come from a snapshot, so they carry the values the records had
at that moment. A file of SQL holds the data of the records themselves; it is
written for the owner alone.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys

ENV_FILE = os.path.expanduser("~/.config/dentalmedic/db.env")
CONTAINER = "dentalmedic-mysql-1"

# The tables whose records other records depend on go first: a patient before
# its appointments, a clinic before its patients.
PARENTS = [
    "Hospital",
    "User",
    "Staff",
    "Patient",
    "Supplier",
    "LabVendor",
    "InsuranceProviderMaster",
    "InventoryCategory",
    "InventoryItem",
    "Medication",
    "Procedure",
    "MembershipPlan",
    "Device",
    "CommunicationTemplate",
    "FormTemplate",
    "Holiday",
]


def read_env(path):
    """Reads the KEY=VALUE file of the installation, without printing it."""
    values = {}
    try:
        handle = open(path, encoding="utf-8")
    except OSError:
        raise SystemExit("cannot read %s" % path)
    with handle:
        for line in handle:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            values[key.strip()] = value.strip().strip('"').strip("'")
    return values


def mysql(env, sql):
    """Runs a statement inside the container, with the password out of the command line."""
    command = [
        "docker",
        "exec",
        "-e",
        "MYSQL_PWD=" + env["MYSQL_PASSWORD"],
        CONTAINER,
        "mysql",
        "--default-character-set=utf8mb4",
        "-u",
        env["MYSQL_USER"],
        env["MYSQL_DATABASE"],
        "-e",
        sql,
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    return result.returncode, (result.stderr or result.stdout).strip()


def ordered(restore):
    """The statements, the tables whose records others depend on first."""
    parents = [(table, entries) for table, entries in restore.items() if table in PARENTS]
    others = [(table, entries) for table, entries in restore.items() if table not in PARENTS]
    parents.sort(key=lambda item: PARENTS.index(item[0]))
    others.sort(key=lambda item: item[0])
    return parents + others


def main():
    parser = argparse.ArgumentParser(description="Puts the lost records back.")
    parser.add_argument("--inventory", required=True, help="the inventory of the snapshot")
    parser.add_argument("--output", required=True, help="where the file of SQL is written")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="apply the statements to the live database, not only write them",
    )
    parser.add_argument(
        "--no-backup",
        action="store_true",
        help="do not ask the installation for a snapshot before writing",
    )
    parser.add_argument(
        "--no-foreign-key-checks",
        action="store_true",
        help="insert the records with the foreign key checks off, for the sake of the order",
    )
    parser.add_argument("--env-file", default=ENV_FILE, help="where the credentials are")
    args = parser.parse_args()

    with open(args.inventory, encoding="utf-8") as handle:
        inventory = json.load(handle)

    restore = inventory.get("restore") or {}
    if not restore:
        print("the inventory holds no records to restore")
        return 0

    statements = []
    for table, entries in ordered(restore):
        for key, entry in entries.items():
            statements.append((table, key, entry.get("label"), entry["statement"]))

    header = [
        "-- Restored from the inventory of a snapshot.",
        "-- Source: %s" % inventory.get("snapshot_path", "the inventory"),
        "-- %d record(s)." % len(statements),
        "",
    ]
    body = []
    for table, key, label, statement in statements:
        body.append("-- %s  %s" % (table, label if label else key))
        body.append(statement)
        body.append("")

    descriptor = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
        handle.write("\n".join(header + body))

    print("%d record(s) -> %s" % (len(statements), args.output))
    for table, key, label, _ in statements:
        print("  %-24s %s%s" % (table, key, "  ·  %s" % label if label else ""))

    if not args.apply:
        print()
        print("nothing was written to the database; --apply does that")
        return 0

    if not args.no_backup:
        if shutil.which("dentalmedic"):
            print()
            print("--- snapshot before writing ---")
            result = subprocess.run(["dentalmedic", "backup"], capture_output=True, text=True)
            if result.returncode != 0:
                raise SystemExit("the snapshot failed; nothing was written")
            for line in (result.stdout or "").splitlines():
                if "snapshot.bak." in line:
                    print("  %s" % line.strip())
                    break
        else:
            print()
            print("the wrapper of the installation was not found: take a snapshot by hand")

    env = read_env(args.env_file)
    for key in ("MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"):
        if key not in env:
            raise SystemExit("%s is missing in %s" % (key, args.env_file))

    print()
    print("--- restoring ---")
    if args.no_foreign_key_checks:
        mysql(env, "SET FOREIGN_KEY_CHECKS=0")

    restored = 0
    already = 0
    failed = 0
    for table, key, label, statement in statements:
        code, message = mysql(env, statement)
        if code == 0:
            restored += 1
            print("  restored  %-22s %s" % (table, key))
        elif "Duplicate entry" in message:
            already += 1
            print("  already there  %-13s %s" % (table, key))
        else:
            failed += 1
            print("  FAILED    %-22s %s: %s" % (table, key, message))

    if args.no_foreign_key_checks:
        mysql(env, "SET FOREIGN_KEY_CHECKS=1")

    print()
    print("%d restored, %d already there, %d failed" % (restored, already, failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
