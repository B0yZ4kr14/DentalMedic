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

--ids — the records, not only the count
----------------------------------------
With `--ids` the inventory also records the primary key of every row of every
table that has one. It is what turns "a table lost three records" into "these
three records are gone": the comparison of two inventories then names them.

    python3 db-inventory.py --output /tmp/before.json --ids --label before-3.7.7

Two things to know about it:

  - the file gets bigger: it now holds one identifier per record, and a
    clinic with a hundred thousand records writes a file of a few megabytes.
    That is why it is an option and not the default;
  - the identifiers are the primary keys, which in this schema are the
    `cuid()` of the record. A table **without** a primary key is not dumped:
    its count is taken and its name is written under
    `tables_without_primary_key`, because the only key it has is a token
    (`VerificationToken`), and a token does not belong in a file that travels.

The identifiers are read with `JSON_ARRAYAGG`, so a value that carries a
quote or a newline comes out properly escaped.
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


def quote(name):
    """`Procedure` and friends are reserved words in MySQL: always in backticks."""
    return "`" + name.replace("`", "``") + "`"


def primary_keys(env):
    """The primary key columns of every table, in order. Tables without one are absent."""
    sql = (
        "SELECT table_name, column_name FROM information_schema.key_column_usage "
        "WHERE table_schema = DATABASE() AND constraint_name = 'PRIMARY' "
        "ORDER BY table_name, ordinal_position"
    )
    keys = {}
    for line in mysql(env, sql).splitlines():
        if not line.strip():
            continue
        table, column = line.split("\t", 1)
        keys.setdefault(table, []).append(column)
    return keys


def count_rows(env, table):
    return int(mysql(env, "SELECT COUNT(*) FROM " + quote(table)).strip())


def read_identifiers(env, table, columns):
    """The primary key of every row of the table, as JSON straight from the engine."""
    if len(columns) == 1:
        expression = quote(columns[0])
    else:
        expression = "JSON_ARRAY(%s)" % ", ".join(quote(column) for column in columns)
    raw = mysql(env, "SELECT JSON_ARRAYAGG(%s) FROM %s" % (expression, quote(table))).strip()
    if not raw or raw == "NULL":
        return []
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        raise SystemExit("cannot read the identifiers of %s" % table)


def main():
    parser = argparse.ArgumentParser(description="Inventory of the database of the host.")
    parser.add_argument("--output", required=True, help="where the JSON is written")
    parser.add_argument("--label", default="", help="a word to tell this moment from another")
    parser.add_argument(
        "--ids",
        action="store_true",
        help="also record the primary key of every row, so that a lost record can be named",
    )
    parser.add_argument("--env-file", default=ENV_FILE, help="where the credentials are")
    args = parser.parse_args()

    env = read_env(args.env_file)
    for key in ("MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"):
        if key not in env:
            raise SystemExit("%s is missing in %s" % (key, args.env_file))

    tables = [line.strip() for line in mysql(env, "SHOW TABLES").splitlines() if line.strip()]
    if not tables:
        raise SystemExit("the database has no tables")

    keys = primary_keys(env) if args.ids else {}
    without_key = sorted(table for table in tables if table not in keys)

    counts = {}
    identifiers = {}
    for table in tables:
        columns = keys.get(table)
        if columns:
            rows = read_identifiers(env, table, columns)
            identifiers[table] = rows
            # The primary key cannot be NULL, so the array holds every row.
            counts[table] = len(rows)
        else:
            counts[table] = count_rows(env, table)

    inventory = {
        "label": args.label,
        "database": env["MYSQL_DATABASE"],
        "tables": len(counts),
        "rows_total": sum(counts.values()),
        "counts": dict(sorted(counts.items())),
    }

    if args.ids:
        inventory["identifiers_recorded"] = True
        inventory["primary_keys"] = {table: keys[table] for table in sorted(keys)}
        inventory["tables_without_primary_key"] = without_key
        inventory["identifiers"] = {
            table: identifiers[table] for table in sorted(identifiers)
        }

    with open(args.output, "w", encoding="utf-8") as handle:
        json.dump(inventory, handle, ensure_ascii=False, indent=2, sort_keys=True)
        handle.write("\n")

    print("%d tables, %d records -> %s" % (inventory["tables"], inventory["rows_total"], args.output))
    if args.ids:
        print(
            "identifiers of %d tables recorded; %d table(s) without a primary key were not dumped"
            % (len(identifiers), len(without_key))
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
