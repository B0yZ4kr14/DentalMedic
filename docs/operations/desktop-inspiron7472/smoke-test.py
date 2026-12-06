#!/usr/bin/env python3
"""Smoke test of the sign-up, sign-in, onboarding and dashboard flows.

Run it **on the host**, against the local instance:

    python3 smoke-test.py

It drives the real HTTP flows of the installed application:

1. creates a throw-away clinic through the public sign-up endpoint;
2. signs in with the password it just chose;
3. checks that the session resolves with the ADMIN role;
4. opens the onboarding wizard and completes it;
5. checks that the dashboard, patients, appointments and settings open
   without bouncing back to the wizard;
6. removes every row it created and verifies the database is back to the
   counts it had before the test.

The clinic of the user is never touched: the test works on its own clinic and
removes it afterwards. Nothing secret is printed.

Exit code 0 means every step passed.

Note: the instance must be reachable at the address the application knows as
its own (`NEXTAUTH_URL`, normally http://localhost:3100): Better Auth checks
the Origin of the request and rejects a mismatch with 403.
"""
import http.cookiejar
import json
import subprocess
import sys
import urllib.error
import urllib.request

BASE = "http://localhost:3100"
STAMP = "SMOKE-TEST"
HOSPITAL = f"Smoke Test Clinic {STAMP}"
EMAIL = "smoke-test@example.invalid"
PASSWORD = "SmokeTest#2026a"
PHONE = "9000000000"

jar = http.cookiejar.CookieJar()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Do not follow redirects: a hop to /login or /onboarding must be visible."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar), NoRedirect)


def call(method, path, body=None):
    """Returns (status, body text, headers)."""
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(BASE + path, data=data, method=method)
    request.add_header("Content-Type", "application/json")
    request.add_header("Origin", BASE)
    request.add_header("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) DentalMedic-SmokeTest")
    try:
        with opener.open(request, timeout=30) as response:
            return response.status, response.read().decode("utf-8", "replace"), dict(response.headers)
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode("utf-8", "replace"), dict(error.headers)


def location(headers):
    for key, value in headers.items():
        if key.lower() == "location":
            return value
    return None


def mysql(query):
    """Runs a query against the MySQL container of the installation."""
    script = (
        'export MYSQL_PWD="$MYSQL_PASSWORD"; '
        'mysql --user="$MYSQL_USER" -N -e "$Q" "$MYSQL_DATABASE"'
    )
    out = subprocess.run(
        ["docker", "exec", "-e", f"Q={query}", "dentalmedic-mysql-1", "sh", "-c", script],
        capture_output=True,
        text=True,
    )
    return out.stdout.strip()


def counts():
    result = {}
    for table in ["Hospital", "User", "Staff", "BaAccount", "BaSession", "AuditLog"]:
        value = mysql(f"SELECT COUNT(*) FROM {table};")
        result[table] = value.splitlines()[-1].strip() if value else "?"
    return result


def cleanup(hospital_id, user_id):
    """Removes every row the test created, children before parents."""
    for column, value in [("hospitalId", hospital_id), ("userId", user_id)]:
        tables = mysql(
            "SELECT DISTINCT TABLE_NAME FROM information_schema.COLUMNS "
            f"WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = '{column}' "
            f"AND TABLE_NAME NOT IN ('Hospital', 'User');"
        )
        for table in [t for t in tables.splitlines() if t.strip()]:
            mysql(f"DELETE FROM `{table}` WHERE `{column}` = '{value}';")

    mysql(f"DELETE FROM `BaVerification` WHERE identifier = '{EMAIL}';")
    mysql(f"DELETE FROM `Hospital` WHERE id = '{hospital_id}';")
    mysql(f"DELETE FROM `User` WHERE id = '{user_id}';")


results = []


def step(name, ok, detail=""):
    results.append((name, ok, detail))
    print(f"[{'OK ' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    return ok


before = counts()
print("contagens antes:", before)
print()

hospital_id = None
user_id = None
try:
    # 1. Sign up a throw-away clinic -----------------------------------------
    status, body, _ = call(
        "POST",
        "/api/public/signup",
        {
            "hospitalName": HOSPITAL,
            "adminName": "Smoke Test Admin",
            "email": EMAIL,
            "phone": PHONE,
            "password": PASSWORD,
        },
    )
    payload = json.loads(body) if body.startswith("{") else {}
    hospital_id = payload.get("hospitalId")
    # The public sign-up is throttled per client address (the abuse guard for
    # an endpoint that creates a clinic per call). If the window is spent,
    # say so plainly instead of failing every step that follows.
    throttled = status == 429
    step(
        "registo público cria a clínica",
        status == 200 and bool(hospital_id),
        "HTTP 429 — a quota de registos deste endereço está esgotada; esperar a janela"
        if throttled
        else f"HTTP {status}",
    )
    if throttled:
        raise SystemExit(
            "O registo público está limitado a 30 por hora e por endereço: "
            "esperar a janela (ou reiniciar o contentor app, que zera a "
            "contagem em memória) e repetir o smoke test."
        )

    user_row = mysql(f"SELECT id FROM User WHERE email = '{EMAIL}';")
    user_id = user_row.splitlines()[-1].strip() if user_row else None
    step("conta de administrador criada", bool(user_id), f"hospital {hospital_id}")

    # 2. Sign in --------------------------------------------------------------
    status, body, _ = call(
        "POST", "/api/auth/sign-in/email", {"email": EMAIL, "password": PASSWORD}
    )
    step("login com palavra-passe", status == 200, f"HTTP {status}")

    # 3. The session resolves -------------------------------------------------
    status, body, _ = call("GET", "/api/auth/get-session")
    session = json.loads(body) if body.startswith("{") else {}
    role = (session.get("user") or {}).get("role")
    step("sessão válida com o papel correcto", status == 200 and role == "ADMIN", f"role={role}")

    # 4. The wizard is reachable ----------------------------------------------
    status, body, headers = call("GET", "/onboarding")
    step(
        "assistente de onboarding abre (sem ciclo)",
        status == 200 and location(headers) is None,
        f"HTTP {status}" + (f" -> {location(headers)}" if location(headers) else ""),
    )

    # 5. Onboarding status ----------------------------------------------------
    status, body, _ = call("GET", "/api/onboarding")
    step("estado do onboarding lido", status == 200, f"HTTP {status}")

    # 6. Complete the onboarding ----------------------------------------------
    status, body, _ = call(
        "POST",
        "/api/onboarding",
        {
            "address": "1 Test Street",
            "city": "Chennai",
            "state": "Tamil Nadu",
            "pincode": "600001",
            "workingHours": json.dumps(
                {
                    "monday": {"open": "09:00", "close": "18:00", "closed": False},
                    "tuesday": {"open": "09:00", "close": "18:00", "closed": False},
                    "wednesday": {"open": "09:00", "close": "18:00", "closed": False},
                    "thursday": {"open": "09:00", "close": "18:00", "closed": False},
                    "friday": {"open": "09:00", "close": "18:00", "closed": False},
                    "saturday": {"open": "09:00", "close": "14:00", "closed": False},
                    "sunday": {"open": None, "close": None, "closed": True},
                }
            ),
        },
    )
    step("onboarding concluído", status == 200, f"HTTP {status}")

    flag = mysql(f"SELECT onboardingCompleted FROM Hospital WHERE id = '{hospital_id}';")
    step(
        "bandeira onboardingCompleted = 1 na base",
        bool(flag) and flag.splitlines()[-1].strip() == "1",
        flag,
    )

    # 7. The dashboard opens --------------------------------------------------
    for path in ["/dashboard", "/patients", "/appointments", "/settings"]:
        status, body, headers = call("GET", path)
        target = location(headers)
        step(
            f"{path} abre sem voltar ao onboarding",
            status == 200 and target is None,
            f"HTTP {status}" + (f" -> {target}" if target else ""),
        )

finally:
    print()
    if hospital_id and user_id:
        cleanup(hospital_id, user_id)
        print(f"limpeza: clínica {hospital_id} e utilizador {user_id} removidos")
    after = counts()
    print("contagens depois:", after)
    same = all(before[table] == after[table] for table in before)
    step("base de dados reposta ao estado anterior", same, f"{before} -> {after}")

failed = [name for name, ok, _ in results if not ok]
print()
print("RESULTADO:", "todos os passos passaram" if not failed else f"falharam: {failed}")
sys.exit(1 if failed else 0)
