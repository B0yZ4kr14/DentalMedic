#!/usr/bin/env python3
"""Removes every row a test created in a clinic, children before parents.

The rows of a clinic are not all reachable through the `hospitalId` column:
the medical history of a patient, for instance, points at the patient and
carries no clinic of its own. Deleting only by `hospitalId` leaves those
rows behind, and they then hold the clinic itself hostage (the foreign key
of the hospital refuses the delete).

So this walks the foreign keys: it collects the rows of the clinic, then
the rows that point at them, and at as many levels as needed, and removes
them all. The foreign key checks are switched off while it works, so the
order does not matter, and they are switched back on afterwards.

Nothing is printed except the number of rows removed per table.
"""

import subprocess


def _run(query, container="dentalmedic-mysql-1"):
    """Runs a query against the MySQL container of the installation."""
    return _run_script([query], container)


def _run_script(statements, container="dentalmedic-mysql-1"):
    """Runs several statements in ONE session.

    The session matters: `SET FOREIGN_KEY_CHECKS` only holds for the session
    that sets it, so the removal has to happen in the same connection that
    turned the checks off.
    """
    script = (
        'export MYSQL_PWD="$MYSQL_PASSWORD"; '
        'mysql --user="$MYSQL_USER" -N --batch --raw -e "$Q" "$MYSQL_DATABASE"'
    )
    query = "\n".join(statements)
    out = subprocess.run(
        ["docker", "exec", "-e", f"Q={query}", container, "sh", "-c", script],
        capture_output=True,
        text=True,
    )
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip() or "A consulta ao MySQL falhou")
    return [line.strip() for line in out.stdout.splitlines() if line.strip()]


def _in_clause(values):
    return "(" + ", ".join("'" + str(v).replace("'", "''") + "'" for v in values) + ")"


def _fk_map():
    """Returns {parent table: [(child table, child column)]}."""
    rows = _run(
        "SELECT DISTINCT REFERENCED_TABLE_NAME, TABLE_NAME, COLUMN_NAME "
        "FROM information_schema.KEY_COLUMN_USAGE "
        "WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL;"
    )
    mapping = {}
    for row in rows:
        parent, child, column = (row.split("\t") + ["", ""])[:3]
        mapping.setdefault(parent, []).append((child, column))
    return mapping


def _tables_with(column):
    rows = _run(
        "SELECT DISTINCT TABLE_NAME FROM information_schema.COLUMNS "
        f"WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = '{column}';"
    )
    return [row for row in rows if row]


def _primary_key(table):
    rows = _run(
        "SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE "
        "WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = "
        f"'{table}' AND CONSTRAINT_NAME = 'PRIMARY';"
    )
    return rows[0] if rows else None


def remove_clinic(hospital_id, email=None):
    """Removes every row of a clinic and the clinic itself."""
    removed = {}

    tenant_tables = [t for t in _tables_with("hospitalId") if t not in ("Hospital", "User")]

    # The rows of the clinic, per table.
    ids = {}

    def remember(table, rows):
        """Adds the rows to what is already known about the table.

        The rows of a table can be reached by the clinic and by the user, and
        a table can have both columns: the rows are added, never replaced, or
        the ones that the second way does not find stay behind.
        """
        if not rows:
            return
        known = ids.setdefault(table, [])
        for row in rows:
            if row not in known:
                known.append(row)

    for table in tenant_tables:
        remember(table, _run(f"SELECT id FROM `{table}` WHERE hospitalId = '{hospital_id}';"))

    # The users of the clinic (the administrator and the collaborators).
    users = _run(f"SELECT id FROM `User` WHERE hospitalId = '{hospital_id}';")
    for table in _tables_with("userId"):
        if table in ("User", "Staff"):
            continue
        rows = _run(
            f"SELECT id FROM `{table}` WHERE userId IN {_in_clause(users)};" if users else "SELECT id FROM `x` WHERE 1=0;"
        )
        remember(table, rows)

    # The rows that point at them, at as many levels as needed.
    fk_map = _fk_map()
    frontier = list(ids.keys())
    seen = set(frontier)
    while frontier:
        parent = frontier.pop()
        for child, column in fk_map.get(parent, []):
            if child in ("Hospital", "User") or child not in _tables_with("id"):
                continue
            parents = ids.get(parent) or []
            if not parents:
                continue
            rows = _run(
                f"SELECT id FROM `{child}` WHERE `{column}` IN {_in_clause(parents)};"
            )
            known = set(ids.get(child, []))
            new = [row for row in rows if row not in known]
            if new:
                ids.setdefault(child, [])
                ids[child].extend(new)
                if child not in seen:
                    seen.add(child)
                    frontier.append(child)

    # The removal itself. The foreign key checks are off for the whole
    # session, so the order does not matter and nothing is left holding the
    # clinic.
    statements = ["SET FOREIGN_KEY_CHECKS=0;"]
    for table, rows in ids.items():
        if not rows:
            continue
        statements.append(f"DELETE FROM `{table}` WHERE id IN {_in_clause(rows)};")
        removed[table] = len(rows)
    # The users of the clinic, their credentials and their sessions.
    if users:
        for table in ("BaAccount", "BaSession"):
            statements.append(f"DELETE FROM `{table}` WHERE userId IN {_in_clause(users)};")
        statements.append(f"DELETE FROM `User` WHERE id IN {_in_clause(users)};")
    if email:
        statements.append(f"DELETE FROM `BaVerification` WHERE identifier = '{email}';")
    statements.append(f"DELETE FROM `Hospital` WHERE id = '{hospital_id}';")
    statements.append("SET FOREIGN_KEY_CHECKS=1;")

    _run_script(statements)

    # What is left of the clinic? Nothing should be.
    leftovers = {}
    for table in sorted(set(list(ids.keys()) + ["User", "Hospital"])):
        if table == "Hospital":
            rows = _run(f"SELECT id FROM `Hospital` WHERE id = '{hospital_id}';")
        elif table == "User":
            rows = _run(f"SELECT id FROM `User` WHERE hospitalId = '{hospital_id}';")
        elif table in tenant_tables:
            rows = _run(f"SELECT id FROM `{table}` WHERE hospitalId = '{hospital_id}';")
        elif table in _tables_with("userId"):
            # A table reached by the user: what is left is what belongs to
            # the users of the clinic.
            if not users:
                continue
            rows = _run(f"SELECT id FROM `{table}` WHERE userId IN {_in_clause(users)};")
        else:
            # A table reached through a foreign key: what is left is what is
            # still there of the rows that were collected.
            rows = _run(
                f"SELECT id FROM `{table}` WHERE id IN {_in_clause(ids.get(table) or ['-'])};"
            )
        if rows:
            leftovers[table] = len(rows)

    return removed, leftovers
