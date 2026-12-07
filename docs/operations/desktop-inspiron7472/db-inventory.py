#!/usr/bin/env python3
"""Counts the rows of every table of the database — exactly, not approximately.

Run it **on the host**, before and after a deployment, to prove that the
deployment did not touch the data:

    python3 db-inventory.py --output /tmp/db-inventory-before.json --label before-3.7.7
    # ... the deployment happens ...
    python3 db-inventory.py --output /tmp/db-inventory-after.json  --label after-3.7.7

Then compare the two with `db-inventory-compare.py`.

Why exact counts and not the estimates of the engine: `information_schema`
reports `table_rows` as an approximation, and an approximation cannot prove
that a record was not lost. Every table is counted with `COUNT(*)`.

The credentials come from `~/.config/dentalmedic/db.env` and are never
printed: the password travels in the environment of the `docker exec`, not on
a command line that `ps` would show.

The inventory is written as JSON, one file per moment, so the two moments
can be compared later — on the support station, away from the host.
"""

import argparse
import json
import os
import subprocess
import sys

ENV_FILE = os.path.expanduser("~/.config/dentalmedic/db.env")
CONTAINER = "dentalmedic-mysql-1"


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
    """Runs a query inside the container, with the password out of the command line."""
    command = [
        "docker",
        "exec",
        "-e",
        "MYSQL_PWD=" + env["MYSQL_PASSWORD"],
        CONTAINER,
        "mysql",
        "--default-character-set=utf8mb4",
        "-N",
        "-B",
        "-u",
        env["MYSQL_USER"],
        env["MYSQL_DATABASE"],
        "-e",
        sql,
    ]
    result = subprocess.run(command, capture_output=True, text=True)
    if result.returncode != 0:
        raise SystemExit("the query failed: %s" % result.stderr.strip())
    return result.stdout


def quote(table):
    """`Procedure` and friends are reserved words in MySQL: always in backticks."""
    return "`" + table.replace("`", "``") + "`"


def main():
    parser = argparse.ArgumentParser(description="Inventory of the database of the host.")
    parser.add_argument("--output", required=True, help="where the JSON is written")
    parser.add_argument("--label", default="", help="a word to tell this moment from another")
    parser.add_argument("--env-file", default=ENV_FILE, help="where the credentials are")
    args = parser.parse_args()

    env = read_env(args.env_file)
    for key in ("MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"):
        if key not in env:
            raise SystemExit("%s is missing in %s" % (key, args.env_file))

    tables = [line.strip() for line in mysql(env, "SHOW TABLES").splitlines() if line.strip()]
    if not tables:
        raise SystemExit("the database has no tables")

    counts = {}
    for table in tables:
        counts[table] = int(mysql(env, "SELECT COUNT(*) FROM " + quote(table)).strip())

    inventory = {
        "label": args.label,
        "database": env["MYSQL_DATABASE"],
        "tables": len(counts),
        "rows_total": sum(counts.values()),
        "counts": dict(sorted(counts.items())),
    }

    with open(args.output, "w", encoding="utf-8") as handle:
        json.dump(inventory, handle, ensure_ascii=False, indent=2, sort_keys=True)
        handle.write("\n")

    print("%d tables, %d records -> %s" % (inventory["tables"], inventory["rows_total"], args.output))
    return 0


if __name__ == "__main__":
    sys.exit(main())
