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

--snapshot — what the lost records were
--------------------------------------
The identifier says *which* record is gone; it does not say what it was.
The snapshot does: it holds the database as it was before the deployment, so
it can say "the record that is gone was the patient Mariana Exemplo, the
invoice INV-202612-0016".

    python3 db-inventory.py --snapshot ~/.local/share/dentalmedic/backups/snapshot.bak.20261207-145415 \
                            --output /tmp/snapshot.json --label snapshot-3.7.8

The script reads `database.sql` of the snapshot — the dump of `mysqldump` —
and builds the same inventory out of it: the count of every table, the
identifier of every record and, on top of that, a **label** that a person can
recognise. The labels come from a curated list of the columns that carry the
business key of each table (the number of the invoice, the name of the
patient, the code of the article); the tables that have no such column are
left with the identifier alone.

A labels carry the names of the patients and of the staff. The file they go
to deserves the same care as the database it came from.

A column whose name smells of a secret — password, token, secret, hash, otp
— is never used as a label, whatever the list says.

--missing-from — the statement that puts a record back
------------------------------------------------------
The label says what the record was; it does not put it back. For that, the
complete row is needed, and the snapshot has it.

    python3 db-inventory.py --snapshot <snapshot> --output /tmp/snapshot.json \
        --missing-from /tmp/db-inventory-after.json

The records the snapshot holds and the live database does not are then given,
each with the **complete statement that inserts it** — the raw text of the
tuple, exactly as `mysqldump` wrote it, so the record goes back byte for
byte:

    "restore": {
      "Patient": {
        "cmxbv1xuq000001o3e6u33276": {
          "label": "PAT202600001 · Mariana · Exemplo",
          "statement": "INSERT INTO `Patient` (`id`,`hospitalId`,…) VALUES ('cmx…','hosp…',…);"
        }
      }
    }

`db-restore.py` turns those statements into a file of SQL, and can apply them.

Two things to know:

  - a file with statements carries the values of the records themselves, a
    password hash of a staff account if that is what was lost. It is written
    for the owner alone (0600), and it is not a file to send around;
  - a table whose live inventory has no identifiers is **not** compared: it
    cannot say what is missing, and guessing would restore records that are
    there. Those tables are listed under `tables_not_compared`.
"""

import argparse
import gzip
import json
import os
import re
import subprocess
import sys

ENV_FILE = os.path.expanduser("~/.config/dentalmedic/db.env")
CONTAINER = "dentalmedic-mysql-1"

# The columns that carry the business key of a table — the ones a person would
# recognise. A table that is not here has no natural name, and is left with
# the identifier alone.
LABEL_COLUMNS = {
    "Hospital": ("name",),
    "User": ("name", "email"),
    "Staff": ("employeeId", "firstName", "lastName"),
    "Patient": ("patientId", "firstName", "lastName"),
    "Invoice": ("invoiceNo",),
    "InvoiceItem": ("description",),
    "Appointment": ("appointmentNo",),
    "Treatment": ("treatmentNo",),
    "TreatmentPlan": ("planNumber", "title"),
    "TreatmentPlanItem": ("toothNumbers",),
    "Prescription": ("prescriptionNo",),
    "PrescriptionMedication": ("medicationName", "dosage"),
    "DentalChartEntry": ("toothNumber", "condition"),
    "LabOrder": ("orderNumber",),
    "LabOrderDocument": ("fileName", "documentType"),
    "PurchaseOrder": ("orderNumber",),
    "Payment": ("paymentNo",),
    "MembershipPlan": ("name",),
    "Device": ("name",),
    "InventoryItem": ("sku", "name"),
    "InventoryCategory": ("name",),
    "InventoryBatch": ("batchNumber",),
    "StockTransaction": ("batchNumber", "referenceType"),
    "Supplier": ("code", "name"),
    "SupplierItem": ("supplierSku",),
    "LabVendor": ("code", "name"),
    "Medication": ("name",),
    "Holiday": ("name",),
    "CommunicationTemplate": ("name",),
    "BulkCommunication": ("name",),
    "MarketingAutomation": ("name",),
    "InsuranceClaim": ("claimNumber",),
    "InsuranceProviderMaster": ("name", "code"),
    "PreAuthorization": ("authNumber",),
    "PatientInsurance": ("policyNumber",),
    "Referral": ("referralCode", "referredName"),
    "LoyaltyTransaction": ("type",),
    "Instrument": ("name", "serialNumber"),
    "SterilizationLog": ("method",),
    "FormTemplate": ("name",),
    "Survey": ("title",),
    "Document": ("fileName", "description"),
    "StaffDocument": ("fileName", "documentType"),
    "Notification": ("title",),
    "AIInsight": ("title",),
    "AISkillExecution": ("skill",),
    "AuditLog": ("action", "entityType"),
    "Setting": ("key",),
    "StaffInvite": ("name", "email"),
    "DataImportJob": ("fileName", "entityType"),
    "VideoConsultation": ("roomName",),
    "CalendarIntegration": ("provider",),
    "PushDevice": ("deviceName",),
    "PatientCommunicationPreference": ("preferredLanguage",),
    "Subscription": ("paymentProvider",),
    "SubscriptionPayment": ("paymentMethod",),
    "EmailLog": ("subject",),
}

# A column whose name smells of a secret is never used as a label.
SENSITIVE = (
    "password",
    "token",
    "secret",
    "hash",
    "salt",
    "otp",
    "apikey",
    "accesskey",
    "privatekey",
    "credential",
)


def is_sensitive(column):
    name = column.lower()
    return any(word in name for word in SENSITIVE)


# --- the live database ------------------------------------------------------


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


# --- the dump of a snapshot -------------------------------------------------

ESCAPES = {
    "0": "\0",
    "'": "'",
    '"': '"',
    "b": "\b",
    "n": "\n",
    "r": "\r",
    "t": "\t",
    "Z": "\x1a",
    "\\": "\\",
}


def field_value(chars, quoted):
    """The value of a field: None for an unquoted NULL, the text otherwise."""
    if not quoted:
        text = "".join(chars)
        return None if text.upper() == "NULL" else text
    return "".join(chars)


def parse_tuples(text, start):
    """Reads the tuples of an INSERT statement.

    Returns the rows and where the statement ended. Each row carries the
    values it was made of and the raw text of the tuple, exactly as the dump
    wrote it.
    """
    rows = []
    row = []
    chars = []
    quoted = False
    in_string = False
    escaped = False
    depth = 0
    tuple_start = start
    index = start
    size = len(text)

    while index < size:
        char = text[index]

        if in_string:
            if escaped:
                chars.append(ESCAPES.get(char, char))
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == "'":
                in_string = False
            else:
                chars.append(char)
            index += 1
            continue

        if char == "'":
            in_string = True
            quoted = True
            index += 1
            continue

        if char == "(":
            depth += 1
            if depth == 1:
                chars = []
                quoted = False
                tuple_start = index
            else:
                chars.append(char)
            index += 1
            continue

        if char == ")":
            depth -= 1
            if depth == 0:
                row.append(field_value(chars, quoted))
                # The raw text of the tuple, exactly as the dump wrote it: a
                # restore that reuses it restores the record byte for byte.
                rows.append((row, text[tuple_start : index + 1]))
                row = []
                chars = []
                quoted = False
            else:
                chars.append(char)
            index += 1
            continue

        if char == "," and depth == 1:
            row.append(field_value(chars, quoted))
            chars = []
            quoted = False
            index += 1
            continue

        if char == ";" and depth == 0:
            break

        if depth > 0 and not quoted:
            chars.append(char)
        index += 1

    return rows, index


def find_closing_paren(text, start):
    """The index of the parenthesis that closes the one at `start`, quotes and all."""
    index = start
    size = len(text)
    depth = 0
    in_string = False
    escaped = False
    while index < size:
        char = text[index]
        if in_string:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == "'":
                in_string = False
        elif char == "'":
            in_string = True
        elif char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                return index
        index += 1
    return -1


def parse_dump(text):
    """The tables of a mysqldump: their columns, their primary key and their rows."""
    tables = {}

    index = 0
    while True:
        found = text.find("CREATE TABLE `", index)
        if found < 0:
            break
        name_end = text.find("`", found + len("CREATE TABLE `"))
        name = text[found + len("CREATE TABLE `") : name_end]
        body_start = text.find("(", name_end)
        body_end = find_closing_paren(text, body_start)
        if body_start < 0 or body_end < 0:
            break

        columns = []
        primary_key = []
        for line in text[body_start + 1 : body_end].split("\n"):
            line = line.strip()
            column = re.match(r"^`([^`]+)`\s+[A-Za-z]", line)
            if column:
                columns.append(column.group(1))
                continue
            key = re.match(r"^PRIMARY KEY\s*\((.+)\)", line, re.IGNORECASE)
            if key:
                primary_key = [part.strip().strip("`") for part in key.group(1).split(",")]

        tables[name] = {"columns": columns, "primary_key": primary_key, "rows": []}
        index = body_end

    index = 0
    while True:
        found = text.find("INSERT INTO `", index)
        if found < 0:
            break
        name_end = text.find("`", found + len("INSERT INTO `"))
        name = text[found + len("INSERT INTO `") : name_end]
        values = text.find("VALUES", name_end)
        if values < 0:
            break
        rows, index = parse_tuples(text, values + len("VALUES"))
        if name in tables:
            tables[name]["rows"].extend(rows)

    return tables


def label_of(values, columns, label_columns):
    """The label of a row: the business key, joined, or None when there is none."""
    if not label_columns:
        return None
    parts = []
    for column in label_columns:
        if column not in columns:
            continue
        value = values[columns.index(column)]
        if value is None:
            continue
        value = str(value).strip()
        if value:
            parts.append(value)
    return " · ".join(parts) if parts else None


def insert_statement(table, columns, raw_tuple):
    """The statement that puts the record back, with the columns named."""
    names = ", ".join("`%s`" % column for column in columns)
    return "INSERT INTO `%s` (%s) VALUES %s;" % (table, names, raw_tuple)


def inventory_of_snapshot(directory, missing_from=None):
    """The inventory of the database a snapshot holds.

    With `missing_from` — the inventory of the live database — the records the
    snapshot holds and the live one does not are given, each with the
    statement that puts it back.
    """
    dump_path = os.path.join(directory, "database.sql")
    if not os.path.exists(dump_path):
        raise SystemExit("the snapshot has no database.sql: %s" % directory)

    opener = gzip.open if dump_path.endswith(".gz") else open
    with opener(dump_path, "rt", encoding="utf-8", errors="replace") as handle:
        text = handle.read()

    tables = parse_dump(text)

    counts = {}
    identifiers = {}
    labels = {}
    restore = {}
    without_key = []
    skipped = []

    for name, table in tables.items():
        rows = table["rows"]
        counts[name] = len(rows)
        columns = table["columns"]
        primary_key = table["primary_key"]

        if not primary_key:
            without_key.append(name)
            continue

        wanted = [column for column in primary_key if column in columns]
        if not wanted:
            without_key.append(name)
            continue

        keys = []
        table_labels = {}
        table_restore = {}
        label_columns = [
            column
            for column in LABEL_COLUMNS.get(name, ())
            if column in columns and not is_sensitive(column)
        ]

        # the records the live database does not have, when the caller says
        # which inventory is the live one
        live_keys = None
        if missing_from is not None:
            live = missing_from.get("identifiers", {}).get(name)
            if live is None:
                # the live inventory has no identifiers for this table: it
                # cannot say what is missing, and guessing would restore
                # records that are there
                skipped.append(name)
            else:
                live_keys = set(key_of(value) for value in live)

        for values, raw in rows:
            key_values = [values[columns.index(column)] for column in wanted]
            key = key_of(key_values)
            keys.append(key_values[0] if len(key_values) == 1 else key_values)
            label = label_of(values, columns, label_columns)
            if label:
                table_labels[key] = label
            if live_keys is not None and key not in live_keys:
                table_restore[key] = {
                    "label": label,
                    "statement": insert_statement(name, columns, raw),
                }

        identifiers[name] = keys
        if table_labels:
            labels[name] = table_labels
        if table_restore:
            restore[name] = table_restore

    database = ""
    match = re.search(r"-- Database:\s*(\S+)", text)
    if match:
        database = match.group(1)

    return {
        "database": database,
        "tables": len(counts),
        "rows_total": sum(counts.values()),
        "counts": dict(sorted(counts.items())),
        "identifiers": {table: identifiers[table] for table in sorted(identifiers)},
        "labels": {table: labels[table] for table in sorted(labels)},
        "restore": {table: restore[table] for table in sorted(restore)},
        "tables_without_primary_key": sorted(without_key),
        "tables_not_compared": sorted(skipped),
    }


def key_of(value):
    """The key of a row identity: the value itself, or the parts joined."""
    if isinstance(value, (list, tuple)):
        return "|".join(str(part) for part in value)
    return str(value)


def main():
    parser = argparse.ArgumentParser(description="Inventory of the database of the host.")
    parser.add_argument("--output", required=True, help="where the JSON is written")
    parser.add_argument("--label", default="", help="a word to tell this moment from another")
    parser.add_argument(
        "--ids",
        action="store_true",
        help="also record the primary key of every row, so that a lost record can be named",
    )
    parser.add_argument(
        "--snapshot",
        metavar="DIRECTORY",
        help="read the database.sql of a snapshot instead of the live database",
    )
    parser.add_argument(
        "--missing-from",
        metavar="FILE",
        help="the inventory of the live database: the records the snapshot holds and it does not are given, with the statement that puts them back",
    )
    parser.add_argument("--env-file", default=ENV_FILE, help="where the credentials are")
    args = parser.parse_args()

    if args.missing_from and not args.snapshot:
        raise SystemExit("--missing-from only makes sense together with --snapshot")

    if args.snapshot:
        live = None
        if args.missing_from:
            with open(args.missing_from, encoding="utf-8") as handle:
                live = json.load(handle)
        inventory = inventory_of_snapshot(args.snapshot, live)
        inventory["source"] = "snapshot"
        inventory["snapshot_path"] = os.path.abspath(args.snapshot)
        if live is not None:
            inventory["missing_from"] = os.path.abspath(args.missing_from)
    else:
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
            "source": "live",
            "database": env["MYSQL_DATABASE"],
            "tables": len(counts),
            "rows_total": sum(counts.values()),
            "counts": dict(sorted(counts.items())),
        }
        if args.ids:
            inventory["identifiers_recorded"] = True
            inventory["primary_keys"] = {table: keys[table] for table in sorted(keys)}
            inventory["tables_without_primary_key"] = without_key
            inventory["identifiers"] = {table: identifiers[table] for table in sorted(identifiers)}

    inventory["label"] = args.label

    # A file with statements to restore carries the values of the records
    # themselves — a password hash of a staff account, if that is what was
    # lost. It is written for the owner alone.
    restore_records = sum(len(entries) for entries in inventory.get("restore", {}).values())
    if restore_records:
        descriptor = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(inventory, handle, ensure_ascii=False, indent=2, sort_keys=True)
            handle.write("\n")
    else:
        with open(args.output, "w", encoding="utf-8") as handle:
            json.dump(inventory, handle, ensure_ascii=False, indent=2, sort_keys=True)
            handle.write("\n")

    print(
        "%d tables, %d records -> %s"
        % (inventory["tables"], inventory["rows_total"], args.output)
    )
    if args.snapshot:
        print(
            "labels of %d tables; %d table(s) without a primary key were not dumped"
            % (len(inventory["labels"]), len(inventory["tables_without_primary_key"]))
        )
        if args.missing_from:
            print(
                "%d record(s) to restore, with the statement that puts them back"
                % restore_records
            )
            if inventory.get("tables_not_compared"):
                print(
                    "%d table(s) were not compared: the live inventory has no identifiers for them"
                    % len(inventory["tables_not_compared"])
                )
    elif args.ids:
        print(
            "identifiers of %d tables recorded; %d table(s) without a primary key were not dumped"
            % (len(inventory["identifiers"]), len(inventory["tables_without_primary_key"]))
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
