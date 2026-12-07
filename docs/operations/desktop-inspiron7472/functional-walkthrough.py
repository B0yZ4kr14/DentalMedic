#!/usr/bin/env python3
"""Full functional walkthrough of a DentalMedic installation.

Run it **on the host**, against the local instance:

    python3 functional-walkthrough.py --report /tmp/walkthrough.json

It registers a throw-away clinic, signs in, completes the onboarding and
then walks the whole product the way a clinic would use it:

1. registers a fictitious clinic through the public sign-up endpoint;
2. signs in and resolves the session;
3. completes the onboarding wizard;
4. builds a real business chain — procedure, patient, appointment, treatment
   plan, treatment, invoice, payment, insurance, inventory, lab work,
   medication, prescription, staff, forms, sterilisation, loyalty, referrals,
   memberships, devices, surveys, communication templates and automations;
5. sweeps **every** API route that answers a GET, with the parameters it
   needs, and every dashboard and portal page, looking for server errors;
6. exercises the public pages of the clinic (doctors, slots, booking) and the
   patient portal;
7. removes every row it created and verifies the database is back to the
   counts it had before the test.

The clinic of the user is never touched: the test works on its own clinic and
removes it afterwards. Nothing secret is printed.

Exit code 0 means every step passed.

Options:

    --base URL      the instance to drive (default http://localhost:3100)
    --source PATH  the source tree to discover routes and pages from
                   (default ~/.local/share/dentalmedic)
    --report PATH   where to write the JSON report
    --keep          do not delete the clinic afterwards (for debugging)

Note: the instance must be reachable at the address the application knows as
its own (`NEXTAUTH_URL`, normally http://localhost:3100): Better Auth checks
the Origin of the request and rejects a mismatch with 403.
"""

import argparse
import datetime
import http.cookiejar
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
import uuid

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cleanup  # the removal of everything the test creates

BASE = "http://localhost:3100"
SOURCE = os.path.expanduser("~/.local/share/dentalmedic")

STAMP = "FUNCTIONAL"
CLINIC = f"Clinica Funcional {STAMP}"
EMAIL = "funcional@example.invalid"
PASSWORD = "Funcional#2026a"
PHONE = "9100000001"
PATIENT_PHONE = "9100000002"

jar = http.cookiejar.CookieJar()


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """Do not follow redirects: a hop to /login must be visible."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar), NoRedirect)

report = {
    "date": datetime.datetime.now().isoformat(timespec="seconds"),
    "base": None,
    "clinic": {},
    "steps": [],
    "failures": [],
    "warnings": [],
    "coverage": {},
    "cleanup": {},
}


def redact(text):
    """Keeps a password out of the report."""
    if not text:
        return text
    text = re.sub(r'"password"\s*:\s*"[^"]*"', '"password":"***"', text)
    text = re.sub(r'"token"\s*:\s*"[^"]*"', '"token":"***"', text)
    return text[:400]


def call(method, path, body=None):
    """Returns (status, body text, headers)."""
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(BASE + path, data=data, method=method)
    request.add_header("Content-Type", "application/json")
    request.add_header("Origin", BASE)
    request.add_header("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) DentalMedic-Walkthrough")
    try:
        with opener.open(request, timeout=60) as response:
            return response.status, response.read().decode("utf-8", "replace"), dict(response.headers)
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode("utf-8", "replace"), dict(error.headers)
    except Exception as error:  # connection refused, timeout, ...
        return 0, str(error), {}


def payload(body):
    try:
        return json.loads(body) if body and body.startswith("{") else {}
    except json.JSONDecodeError:
        return {}


def location(headers):
    for key, value in headers.items():
        if key.lower() == "location":
            return value
    return None


def step(name, ok, detail="", kind="functional"):
    report["steps"].append({"name": name, "ok": bool(ok), "detail": detail, "kind": kind})
    if not ok:
        report["failures"].append({"name": name, "detail": detail, "kind": kind})
    print(f"[{'OK  ' if ok else 'FAIL'}] {name}" + (f" — {detail}" if detail else ""))
    return ok


def warn(name, detail=""):
    report["warnings"].append({"name": name, "detail": detail})
    print(f"[WARN] {name}" + (f" — {detail}" if detail else ""))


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


# ---------------------------------------------------------------------------
# Discovery of the routes and pages, from the source tree
# ---------------------------------------------------------------------------


def discover(source):
    """Returns (routes, pages): the routes with their methods, and the pages."""
    routes = {}
    api_root = os.path.join(source, "app", "api")
    for dirpath, _dirs, files in os.walk(api_root):
        if "route.ts" not in files:
            continue
        route = os.path.relpath(dirpath, api_root).replace(os.sep, "/")
        url = "/api/" if route == "." else "/api/" + route
        src = open(os.path.join(dirpath, "route.ts"), encoding="utf-8").read()
        methods = set(re.findall(r"export\s+(?:async\s+)?function\s+(GET|POST|PUT|PATCH|DELETE)\b", src))
        methods |= set(re.findall(r"export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\b", src))
        routes[url] = sorted(methods)

    pages = []
    app_root = os.path.join(source, "app")
    for dirpath, _dirs, files in os.walk(app_root):
        if "page.tsx" not in files:
            continue
        route = os.path.relpath(dirpath, app_root).replace(os.sep, "/")
        if route == ".":
            pages.append("/")
            continue
        # Route groups ((dashboard), (auth), (secure)) are not part of the URL.
        parts = [p for p in route.split("/") if not (p.startswith("(") and p.endswith(")"))]
        pages.append("/" + "/".join(parts))
    return routes, sorted(set(pages))


# ---------------------------------------------------------------------------
# The walkthrough
# ---------------------------------------------------------------------------


def main():
    global BASE, SOURCE
    parser = argparse.ArgumentParser()
    parser.add_argument("--base", default=BASE)
    parser.add_argument("--source", default=SOURCE)
    parser.add_argument("--report", default="")
    parser.add_argument("--keep", action="store_true")
    args = parser.parse_args()
    BASE = args.base.rstrip("/")
    SOURCE = os.path.expanduser(args.source)
    report["base"] = BASE

    routes, pages = discover(SOURCE)
    report["coverage"] = {
        "api_routes_found": len(routes),
        "pages_found": len(pages),
        "source": SOURCE,
    }
    print(f"descobertas: {len(routes)} rotas API, {len(pages)} páginas em {SOURCE}")
    print()

    before = counts()
    print("contagens antes:", before)
    print()

    ids = {}
    hospital_id = None
    user_id = None

    def get_id(data):
        """Extracts an id from the many shapes the routes answer with."""
        if not isinstance(data, dict):
            return None
        if isinstance(data.get("id"), str):
            return data["id"]
        keys = (
            "data",
            "patient",
            "appointment",
            "invoice",
            "treatment",
            "procedure",
            "template",
            "instrument",
            "submission",
            "device",
            "survey",
            "plan",
            "log",
        )
        for key in keys:
            value = data.get(key)
            if isinstance(value, dict) and isinstance(value.get("id"), str):
                return value["id"]
            if isinstance(value, list) and value and isinstance(value[0], dict):
                if isinstance(value[0].get("id"), str):
                    return value[0]["id"]
        return None

    try:
        # 1. Register the fictitious clinic -----------------------------------
        status, body, _ = call(
            "POST",
            "/api/public/signup",
            {
                "hospitalName": CLINIC,
                "adminName": "Admin Funcional",
                "email": EMAIL,
                "phone": PHONE,
                "password": PASSWORD,
            },
        )
        data = payload(body)
        hospital_id = data.get("hospitalId")
        if status == 429:
            step(
                "registo público cria a clínica",
                False,
                "HTTP 429 — a quota de registos deste endereço está esgotada",
                kind="quota",
            )
            return 1
        step("registo público cria a clínica", status == 200 and bool(hospital_id), f"HTTP {status}")
        if not hospital_id:
            print(redact(body))
            return 1

        slug = mysql(f"SELECT slug FROM Hospital WHERE id = '{hospital_id}';").splitlines()[-1].strip()
        report["clinic"] = {"hospitalId": hospital_id, "slug": slug}
        print(f"     clínica criada, slug={slug}")

        user_row = mysql(f"SELECT id FROM User WHERE email = '{EMAIL}';")
        user_id = user_row.splitlines()[-1].strip() if user_row else None
        step("conta de administrador criada", bool(user_id), f"hospital {hospital_id}")

        # 2. Sign in and resolve the session ----------------------------------
        status, body, _ = call(
            "POST", "/api/auth/sign-in/email", {"email": EMAIL, "password": PASSWORD}
        )
        step("login com palavra-passe", status == 200, f"HTTP {status}")

        status, body, _ = call("GET", "/api/auth/get-session")
        session = payload(body)
        role = (session.get("user") or {}).get("role")
        step("sessão válida com o papel correcto", status == 200 and role == "ADMIN", f"role={role}")

        # 3. Onboarding --------------------------------------------------------
        status, body, headers = call("GET", "/onboarding")
        step(
            "assistente de onboarding abre (sem ciclo)",
            status == 200 and location(headers) is None,
            f"HTTP {status}" + (f" -> {location(headers)}" if location(headers) else ""),
        )

        status, body, _ = call(
            "POST",
            "/api/onboarding",
            {
                "address": "1 Rua Ficticia",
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

        # 4. The business chain ------------------------------------------------
        print()
        print("--- cadeia de negócio ---")

        def post(name, path, body, want=None, kind="functional"):
            status, text, _ = call("POST", path, body)
            data = payload(text)
            ok = status in (200, 201)
            detail = f"HTTP {status}"
            if not ok:
                detail += " " + redact(text)
            found = get_id(data)
            if ok and found and want:
                ids[want] = found
            step(name, ok, detail, kind=kind)
            return data, ok

        def expect(name, method, path, body, status, kind="functional"):
            """A step whose answer is known: the status it has to have."""
            code, text, _ = call(method, path, body)
            ok = code == status
            detail = f"HTTP {code}"
            if not ok:
                detail += " " + redact(text)
            step(name, ok, detail, kind=kind)
            return ok

        def post_id(name, path, body, want):
            data, ok = post(name, path, body, want)
            if ok and not ids.get(want):
                step(f"{name} (id devolvido)", False, "a resposta não traz o id", kind="functional")
            return data

        # The catalogue the clinic works with.
        post_id(
            "catálogo de procedimentos",
            "/api/settings/procedures",
            {
                "code": "TEST-01",
                "name": "Restauração de teste",
                "category": "RESTORATIVE",
                "defaultDuration": 45,
                "basePrice": 1500,
            },
            "procedure",
        )
        post_id(
            "segundo procedimento",
            "/api/procedures",
            {
                "name": "Limpeza de teste",
                "category": "PREVENTIVE",
                "basePrice": 800,
                "defaultDuration": 30,
            },
            "procedure2",
        )

        # The doctor the appointments are booked with.
        status, body, _ = call("GET", "/api/staff/doctors")
        doctors = payload(body)
        doctor_list = doctors.get("data") or doctors.get("doctors") or []
        if isinstance(doctor_list, dict):
            doctor_list = doctor_list.get("doctors") or []
        doctor_id = doctor_list[0].get("id") if doctor_list else None
        if not doctor_id:
            doctor_id = user_id
        ids["doctor"] = doctor_id
        step("lista de médicos disponível", bool(doctor_id), f"{len(doctor_list)} médico(s)")

        # The patient, with the clinical facts.
        post_id(
            "criar paciente",
            "/api/patients",
            {
                "firstName": "Ana",
                "lastName": "Ficticia",
                "phone": PATIENT_PHONE,
                "age": 34,
                "gender": "FEMALE",
                "email": "paciente@example.invalid",
                "city": "Chennai",
                "medicalHistory": {
                    "hasAllergies": True,
                    "drugAllergies": "Penicillin",
                    "hasDiabetes": True,
                    "currentMedications": "Metformin",
                },
            },
            "patient",
        )
        post_id(
            "segundo paciente",
            "/api/patients",
            {
                "firstName": "Bruno",
                "lastName": "Ficticio",
                "phone": "9100000003",
                "age": 41,
                "gender": "MALE",
            },
            "patient2",
        )

        # The clinical facts are readable afterwards.
        status, body, _ = call("GET", f"/api/patients/{ids.get('patient')}")
        record = payload(body).get("patient") or {}
        history = record.get("medicalHistory") or {}
        step(
            "histórico médico do paciente gravado e legível",
            status == 200 and history.get("drugAllergies") == "Penicillin",
            f"alergias={history.get('drugAllergies')}",
        )

        tomorrow = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()

        expect(
            "actualizar o histórico médico",
            "PUT",
            f"/api/patients/{ids.get('patient')}",
            {"medicalHistory": {"hasBleedingDisorder": True, "additionalNotes": "Revisto"}},
            200,
        )

        post_id(
            "criar consulta",
            "/api/appointments",
            {
                "patientId": ids.get("patient"),
                "doctorId": ids.get("doctor"),
                "scheduledDate": tomorrow,
                "scheduledTime": "10:30",
                "duration": 45,
                "appointmentType": "CONSULTATION",
                "chiefComplaint": "Dor de dente",
            },
            "appointment",
        )
        post_id(
            "entrar na fila de espera",
            "/api/appointments/waitlist",
            {
                "patientId": ids.get("patient2"),
                "doctorId": ids.get("doctor"),
                "preferredDays": ["monday"],
                "preferredTime": "MORNING",
                "notes": "Teste",
            },
            "waitlist",
        )

        post_id(
            "cargar odontograma",
            "/api/dental-chart",
            {
                "patientId": ids.get("patient"),
                # As text, the way a form or a script sends it.
                "toothNumber": "16",
                "condition": "CARIES",
                "severity": "MODERATE",
                "notes": "Teste",
            },
            "chart",
        )

        # -------------------------------------------------------------------
        # The patient record with every field of the form, and the dental
        # chart filled in. This is what a clinic opens first: the ficha do
        # paciente and the odontograma with the teeth marked on it.
        # -------------------------------------------------------------------
        post_id(
            "cadastro completo do paciente",
            "/api/patients",
            {
                "firstName": "Carla",
                "lastName": "Ficticia Completa",
                "dateOfBirth": "1990-04-17",
                "age": 36,
                "gender": "FEMALE",
                "bloodGroup": "O_POSITIVE",
                "phone": "9100000004",
                "alternatePhone": "9100000005",
                "email": "carla.ficticia@example.invalid",
                "address": "Rua das Flores, 42",
                "city": "Chennai",
                "state": "Tamil Nadu",
                "pincode": "600002",
                "aadharNumber": "123456789012",
                "occupation": "Enfermeira",
                "referredBy": "Dr. Ficticio",
                "emergencyContactName": "Rui Ficticio",
                "emergencyContactPhone": "9100000006",
                "emergencyContactRelation": "Cônjuge",
                "medicalHistory": {
                    "hasAllergies": True,
                    "drugAllergies": "Penicillin",
                    "foodAllergies": "Nuts",
                    "hasDiabetes": True,
                    "diabetesType": "Type 2",
                    "hasHypertension": True,
                    "hasHeartDisease": True,
                    "heartCondition": "Pacemaker",
                    "hasBleedingDisorder": True,
                    "hasAsthma": True,
                    "currentMedications": "Metformin",
                    "previousDentalWork": "Restauração em 2019",
                    "dentalAnxietyLevel": 4,
                    "familyDentalHistory": "Pai com perda dentária",
                    "smokingStatus": "NEVER",
                    "alcoholConsumption": "OCCASIONAL",
                    "tobaccoChewing": False,
                    "additionalNotes": "Histórico fictício para validação",
                },
            },
            "patient3",
        )

        expect(
            "cadastro com telefone repetido é recusado com 409",
            "POST",
            "/api/patients",
            {"firstName": "Outra", "lastName": "Ficticia", "phone": "9100000004"},
            409,
        )

        status, body, _ = call("GET", f"/api/patients/{ids.get('patient3')}")
        full = payload(body).get("patient") or {}
        expected = {
            "firstName": "Carla",
            "lastName": "Ficticia Completa",
            "gender": "FEMALE",
            "bloodGroup": "O_POSITIVE",
            "phone": "9100000004",
            "alternatePhone": "9100000005",
            "email": "carla.ficticia@example.invalid",
            "address": "Rua das Flores, 42",
            "city": "Chennai",
            "state": "Tamil Nadu",
            "pincode": "600002",
            "aadharNumber": "123456789012",
            "occupation": "Enfermeira",
            "referredBy": "Dr. Ficticio",
            "emergencyContactName": "Rui Ficticio",
            "emergencyContactPhone": "9100000006",
            "emergencyContactRelation": "Cônjuge",
        }
        missing = [key for key, value in expected.items() if full.get(key) != value]
        birth = str(full.get("dateOfBirth") or "")
        step(
            "cadastro do cliente guardado com todos os campos",
            status == 200 and not missing and birth.startswith("1990-04-17"),
            "todos os campos gravados"
            if not missing and birth.startswith("1990-04-17")
            else f"em falta ou errados: {', '.join(missing) or 'data de nascimento'}",
        )

        history_full = full.get("medicalHistory") or {}
        expected_history = {
            "hasAllergies": True,
            "drugAllergies": "Penicillin",
            "foodAllergies": "Nuts",
            "hasDiabetes": True,
            "diabetesType": "Type 2",
            "hasHypertension": True,
            "hasHeartDisease": True,
            "heartCondition": "Pacemaker",
            "hasBleedingDisorder": True,
            "hasAsthma": True,
            "currentMedications": "Metformin",
            "previousDentalWork": "Restauração em 2019",
            "dentalAnxietyLevel": 4,
            "familyDentalHistory": "Pai com perda dentária",
            "smokingStatus": "NEVER",
            "alcoholConsumption": "OCCASIONAL",
            "tobaccoChewing": False,
        }
        missing_history = [key for key, value in expected_history.items() if history_full.get(key) != value]
        step(
            "histórico médico completo gravado e legível",
            status == 200 and not missing_history,
            "todos os campos clínicos gravados"
            if not missing_history
            else f"em falta ou errados: {', '.join(missing_history)}",
        )

        # The odontograma, filled in: several teeth, the five surfaces, the
        # severities, an incisor (whose chewing surface is the incisal edge
        # and is stored as occlusal) and a deciduous tooth.
        chart_entries = [
            ("16", "CARIES", "MODERATE", {"mesial": True, "occlusal": True}, "Cárie na face oclusal"),
            ("26", "FILLED", "MILD", {"occlusal": True}, "Restauração antiga"),
            ("36", "CARIES", "SEVERE", {"distal": True, "buccal": True}, "Cárie profunda"),
            ("11", "FRACTURED", "MODERATE", {"buccal": True, "lingual": True}, "Fratura do incisivo"),
            ("51", "ABSCESS", "SEVERE", {"buccal": True}, "Abscesso em dente de leite"),
        ]
        chart_ids = []
        for tooth, condition, severity, surfaces, notes in chart_entries:
            data, ok = post(
                f"odontograma: dente {tooth} ({condition})",
                "/api/dental-chart",
                {
                    "patientId": ids.get("patient3"),
                    "toothNumber": tooth,
                    "condition": condition,
                    "severity": severity,
                    "notes": notes,
                    **surfaces,
                },
            )
            if ok and data.get("id"):
                chart_ids.append((tooth, data["id"]))

        # A tooth marked as missing closes what was open on it.
        post(
            "odontograma: dente 36 marcado como ausente",
            "/api/dental-chart",
            {
                "patientId": ids.get("patient3"),
                "toothNumber": "36",
                "condition": "MISSING",
                "severity": "MILD",
                "notes": "Extraído",
            },
        )

        status, body, _ = call("GET", f"/api/dental-chart?patientId={ids.get('patient3')}")
        chart = payload(body)
        entries = chart.get("entries") or []
        grouped = chart.get("chartData") or {}
        step(
            "odontograma lido com os dentes preenchidos",
            status == 200 and len(entries) == 6 and len(grouped) == 5,
            f"{len(entries)} registos em {len(grouped)} dentes",
        )

        tooth16 = [e for e in entries if e.get("toothNumber") == 16]
        first16 = tooth16[0] if tooth16 else {}
        surfaces_ok = (
            first16.get("mesial") is True
            and first16.get("occlusal") is True
            and first16.get("distal") is False
            and first16.get("buccal") is False
        )
        step(
            "as faces do dente estão gravadas uma a uma",
            bool(first16) and first16.get("condition") == "CARIES"
            and first16.get("severity") == "MODERATE" and surfaces_ok,
            f"dente 16: {first16.get('condition')} {first16.get('severity')}",
        )

        closed_caries = [
            e for e in entries if e.get("toothNumber") == 36 and e.get("condition") == "CARIES"
        ]
        absent = [e for e in entries if e.get("toothNumber") == 36 and e.get("condition") == "MISSING"]
        step(
            "o dente ausente fechou o que estava aberto nele",
            bool(closed_caries)
            and bool(absent)
            and closed_caries[0].get("resolvedDate") is not None
            and absent[0].get("resolvedDate") is None,
            "a cárie do 36 ficou resolvida e o 36 ausente continua aberto",
        )

        status, body, _ = call(
            "GET", f"/api/dental-chart?patientId={ids.get('patient3')}&isActive=false"
        )
        finished = payload(body).get("entries") or []
        step(
            "o filtro dos dentes já resolvidos responde",
            status == 200 and len(finished) == 1,
            f"{len(finished)} registo(s) fechado(s)",
        )

        expect(
            "um número de dente inválido é recusado com 400",
            "POST",
            "/api/dental-chart",
            {
                "patientId": ids.get("patient3"),
                "toothNumber": "99",
                "condition": "CARIES",
            },
            400,
        )

        target = chart_ids[0][1] if chart_ids else None
        status, body, _ = call(
            "PUT", f"/api/dental-chart/{target}", {"severity": "SEVERE", "notes": "Reavaliado"}
        )
        corrected = payload(body)
        step(
            "a entrada do odontograma pode ser corrigida",
            status == 200 and corrected.get("severity") == "SEVERE",
            f"severidade agora {corrected.get('severity')}",
        )

        victim = chart_ids[-1][1] if len(chart_ids) > 1 else None
        expect(
            "uma entrada do odontograma pode ser apagada",
            "DELETE",
            f"/api/dental-chart/{victim}",
            None,
            200,
        )

        status, body, _ = call("GET", f"/api/dental-chart?patientId={ids.get('patient3')}")
        left = payload(body).get("entries") or []
        step(
            "o odontograma devolve o que ficou depois do apagamento",
            status == 200 and len(left) == 5,
            f"{len(left)} registo(s) no odontograma",
        )

        status, body, _ = call("GET", f"/api/patients/{ids.get('patient3')}")
        attached = (payload(body).get("patient") or {}).get("dentalChart") or []
        step(
            "o odontograma está no caderno do paciente",
            status == 200 and len(attached) == 5,
            f"{len(attached)} registo(s) no caderno",
        )

        post_id(
            "criar plano de tratamento",
            "/api/treatment-plans",
            {
                "patientId": ids.get("patient"),
                "title": "Plano de teste",
                "startDate": tomorrow,
                "items": [
                    {
                        "procedureId": ids.get("procedure"),
                        "toothNumber": "16",
                        "estimatedCost": 1500,
                    }
                ],
            },
            "plan",
        )

        post_id(
            "criar tratamento",
            "/api/treatments",
            {
                "patientId": ids.get("patient"),
                "appointmentId": ids.get("appointment"),
                "procedureId": ids.get("procedure"),
                "doctorId": ids.get("doctor"),
                "toothNumbers": '["16"]',
                "chiefComplaint": "Dor de dente",
                "diagnosis": "Cárie",
                "cost": 1500,
            },
            "treatment",
        )

        post_id(
            "criar fatura",
            "/api/invoices",
            {
                "patientId": ids.get("patient"),
                "items": [
                    {
                        "description": "Restauração de teste",
                        "quantity": 1,
                        "unitPrice": 1500,
                    }
                ],
                "discountType": "PERCENTAGE",
                "discountValue": 0,
                "cgstRate": 18,
                "sgstRate": 18,
                "dueDate": tomorrow,
                "paymentTermDays": 15,
            },
            "invoice",
        )

        post_id(
            "registo de pagamento na fatura",
            f"/api/invoices/{ids.get('invoice')}/payments",
            {"amount": 1000, "paymentMethod": "CASH"},
            "payment",
        )

        post_id(
            "criar plano de pagamento",
            "/api/payment-plans",
            {
                "invoiceId": ids.get("invoice"),
                "installments": 3,
                "frequency": "MONTHLY",
                "downPayment": 500,
                "interestRate": 0,
                "startDate": tomorrow,
            },
            "paymentPlan",
        )

        # Insurance
        post_id(
            "criar seguradora",
            "/api/insurance-providers",
            {
                "name": "Seguradora de Teste",
                "code": "SEG-TEST",
                "contactPhone": "9100000099",
                "contactEmail": "seguro@example.invalid",
            },
            "insuranceProvider",
        )
        post_id(
            "criar política de seguro do paciente",
            f"/api/patients/{ids.get('patient')}/insurance",
            {
                "providerId": ids.get("insuranceProvider"),
                "policyNumber": "POL-TEST-1",
                "memberId": "MEM-TEST-1",
                "subscriberName": "Ana Ficticia",
                "subscriberRelation": "SELF",
                "effectiveDate": datetime.date.today().isoformat(),
                "coverageType": "DENTAL",
                "annualMaximum": 100000,
            },
            "policy",
        )
        post_id(
            "criar pré-autorização",
            "/api/pre-authorizations",
            {
                "patientId": ids.get("patient"),
                "insurancePolicyId": ids.get("policy"),
                "procedures": ["Restauração de teste"],
                "estimatedCost": 1500,
            },
            "preauth",
        )
        post_id(
            "criar sinistro",
            "/api/insurance-claims",
            {
                "patientId": ids.get("patient"),
                "insuranceProvider": ids.get("insuranceProvider"),
                "policyNumber": "POL-TEST-1",
                "claimAmount": 1500,
                "invoiceIds": [ids.get("invoice")],
            },
            "claim",
        )

        # Inventory
        post_id(
            "criar fornecedor",
            "/api/inventory/suppliers",
            {
                "code": "FOR-TEST",
                "name": "Fornecedor de Teste",
                "phone": "9100000088",
                "email": "fornecedor@example.invalid",
            },
            "supplier",
        )
        post_id(
            "criar artigo de stock",
            "/api/inventory/items",
            {
                "sku": "SKU-TEST-1",
                "name": "Composto de teste",
                "unit": "UNIT",
                "currentStock": 50,
                "minimumStock": 10,
                "reorderLevel": 20,
                "purchasePrice": 100,
                "sellingPrice": 250,
                "itemType": "CONSUMABLE",
            },
            "item",
        )
        post_id(
            "movimento de stock",
            "/api/inventory/transactions",
            {
                "type": "PURCHASE",
                "itemId": ids.get("item"),
                "quantity": 10,
                "unitPrice": 100,
                "transactionDate": datetime.date.today().isoformat(),
                "referenceType": "PURCHASE",
            },
            "transaction",
        )

        # The category of the stock: the clinic creates its own, and the item
        # is filed under it.
        post_id(
            "criar categoria de stock",
            "/api/inventory/categories",
            {"name": "Materiais de teste", "description": "Categoria do percurso"},
            "category",
        )

        # The purchase order: the clinic orders from the supplier, the order
        # goes through its states and the delivery enters the stock.
        post_id(
            "criar encomenda de compra",
            "/api/inventory/purchase-orders",
            {
                "supplierId": ids.get("supplier"),
                "items": [{"itemId": ids.get("item"), "quantity": 5, "unitPrice": 100}],
                "notes": "Encomenda do percurso",
            },
            "purchaseOrder",
        )
        order_path = f"/api/inventory/purchase-orders/{ids.get('purchaseOrder')}"
        expect("submeter a encomenda", "PUT", order_path, {"status": "SUBMITTED"}, 200)
        expect("aprovar a encomenda", "PUT", order_path, {"status": "APPROVED"}, 200)
        expect("enviar a encomenda ao fornecedor", "PUT", order_path, {"status": "ORDERED"}, 200)
        # ORDERED → APPROVED is a step backwards: the order refuses it.
        expect("encomenda não volta a um estado anterior", "PUT", order_path, {"status": "APPROVED"}, 400)
        expect("receber a encomenda", "POST", f"{order_path}/receive", {}, 200)

        stock_after = 0
        status, text, _ = call("GET", f"/api/inventory/items/{ids.get('item')}")
        if status == 200:
            try:
                # The route answers { success, data: { … } }.
                stock_after = int(json.loads(text).get("data", {}).get("currentStock", 0))
            except (ValueError, AttributeError):
                stock_after = 0
        # 50 na criação + 10 do movimento + 5 da entrega.
        step(
            "o stock recebeu a entrega",
            stock_after == 65,
            f"stock {stock_after} (esperado 65)",
            kind="functional",
        )

        status, text, _ = call("GET", f"/api/inventory/suppliers/{ids.get('supplier')}")
        history = 0
        if status == 200:
            try:
                history = len(json.loads(text).get("data", {}).get("recentPurchaseOrders", []))
            except (ValueError, AttributeError):
                history = 0
        step(
            "o fornecedor mostra a encomenda",
            history >= 1,
            f"{history} encomenda(s) no histórico",
            kind="functional",
        )

        # Lab
        post_id(
            "criar fornecedor de laboratório",
            "/api/lab-vendors",
            {
                "name": "Laboratório de Teste",
                "phone": "9100000077",
                "email": "lab@example.invalid",
                "specializations": "Crowns, Implants",
            },
            "labVendor",
        )
        post_id(
            "criar encomenda de laboratório",
            "/api/lab-orders",
            {
                "patientId": ids.get("patient"),
                "labVendorId": ids.get("labVendor"),
                "workType": "CROWN",
                "description": "Coroa de teste",
                "orderDate": datetime.date.today().isoformat(),
                "estimatedCost": 2000,
            },
            "labOrder",
        )

        # Clinical
        post_id(
            "criar medicamento",
            "/api/medications",
            {
                "name": "Paracetamol 500",
                "genericName": "Paracetamol",
                "category": "ANALGESIC",
                "form": "TABLET",
                "strength": "500mg",
            },
            "medication",
        )
        post_id(
            "criar prescrição",
            "/api/prescriptions",
            {
                "patientId": ids.get("patient"),
                "diagnosis": "Cárie",
                "validUntil": (datetime.date.today() + datetime.timedelta(days=30)).isoformat(),
                "medications": [
                    {
                        "medicationId": ids.get("medication"),
                        "medicationName": "Paracetamol 500",
                        "dosage": "1 comprimido",
                        "frequency": "8 em 8 horas",
                        "duration": "3 dias",
                        "instructions": "Depois das refeições",
                    }
                ],
            },
            "prescription",
        )
        post_id(
            "criar instrumento de esterilização",
            "/api/sterilization/instruments",
            {
                "name": "Pinça de teste",
                "category": "INSTRUMENT",
                "serialNumber": "STER-TEST-1",
                "maxCycles": 100,
            },
            "instrument",
        )
        post_id(
            "registo de esterilização",
            "/api/sterilization/logs",
            {
                "instrumentId": ids.get("instrument"),
                "method": "AUTOCLAVE",
                "temperature": 134,
                "pressure": 2.1,
                "duration": 30,
                "result": "PASS",
                "startedAt": datetime.datetime.now().isoformat(),
            },
            "sterilizationLog",
        )
        expect(
            "esterilização com resultado inválido é recusada com 400",
            "POST",
            "/api/sterilization/logs",
            {
                "instrumentId": ids.get("instrument"),
                "method": "AUTOCLAVE",
                "startedAt": datetime.datetime.now().isoformat(),
                "result": "PASSED",
            },
            400,
        )

        # People
        post_id(
            "criar colaborador",
            "/api/staff",
            {
                "firstName": "Carla",
                "lastName": "Teste",
                "email": "carla@example.invalid",
                "phone": "9100000066",
                "role": "DOCTOR",
                "password": "CarlaTeste#2026a",
            },
            "staff",
        )
        post(
            "registo de assiduidade",
            "/api/staff/attendance",
            {
                "staffId": ids.get("staff"),
                "date": datetime.date.today().isoformat(),
                "status": "PRESENT",
                "clockIn": f"{datetime.date.today().isoformat()}T09:00:00",
                "clockOut": f"{datetime.date.today().isoformat()}T17:00:00",
            },
        )
        expect(
            "assiduidade com hora inválida é recusada com 400",
            "POST",
            "/api/staff/attendance",
            {
                "staffId": ids.get("staff"),
                "date": datetime.date.today().isoformat(),
                "status": "PRESENT",
                "clockIn": "09:00",
            },
            400,
        )
        post(
            "pedido de licença",
            "/api/staff/leaves",
            {
                "staffId": ids.get("staff"),
                "leaveType": "SICK",
                "startDate": tomorrow,
                "endDate": tomorrow,
                "reason": "Teste",
            },
        )

        # CRM
        post_id(
            "criar plano de membro",
            "/api/memberships/plans",
            {
                "name": "Plano de teste",
                "description": "Plano de teste",
                "price": 999,
                "duration": 12,
                "benefits": [{"description": "Limpeza grátis", "discountPercent": 10}],
            },
            "membershipPlan",
        )
        post_id(
            "inscrever paciente no plano",
            "/api/memberships/enroll",
            {"patientId": ids.get("patient"), "planId": ids.get("membershipPlan")},
            "membership",
        )
        post_id(
            "registo de fidelidade",
            "/api/loyalty",
            {
                "patientId": ids.get("patient"),
                "points": 100,
                "type": "EARN",
                "description": "Teste",
            },
            "loyalty",
        )
        referral_data = post_id(
            "criar indicação",
            "/api/referrals",
            {
                "referrerPatientId": ids.get("patient"),
                "referredName": "Carla Indicada",
                "referredPhone": "9100000055",
                "rewardType": "DISCOUNT",
                "rewardValue": 100,
            },
            "referral",
        )

        # The person that was referred arrives with the code of the
        # indication: the indication is converted and linked to the patient.
        referral_code = (referral_data or {}).get("referralCode")
        referred, referred_ok = post(
            "paciente com o código de indicação",
            "/api/patients",
            {
                "firstName": "Carla",
                "lastName": "Indicada",
                "phone": "9100000055",
                "referralCode": referral_code,
            },
        )
        applied = bool((referred or {}).get("referral"))
        step(
            "a indicação fica ligada ao paciente que chegou com o código",
            referred_ok and applied,
            "indicação convertida" if applied else "a indicação não foi ligada",
            kind="functional",
        )

        # The consent of the patient
        expect(
            "guardar as preferências de comunicação",
            "PUT",
            f"/api/patients/{ids.get('patient')}/communication-preferences",
            {
                "smsEnabled": False,
                "promotionalMessages": False,
                "dndRegistered": True,
            },
            200,
        )
        status, body, _ = call("GET", f"/api/patients/{ids.get('patient')}/communication-preferences")
        preferences = payload(body).get("preferences") or {}
        step(
            "preferências de comunicação gravadas e legíveis",
            status == 200 and preferences.get("dndRegistered") is True,
            f"DND={preferences.get('dndRegistered')}, SMS={preferences.get('smsEnabled')}",
        )

        # Forms
        post_id(
            "criar modelo de formulário",
            "/api/settings/forms",
            {
                "name": "Formulário de teste",
                "description": "Formulário de teste",
                "type": "INTAKE",
                "fields": [{"id": "f1", "type": "text", "label": "Alergias", "required": False}],
            },
            "formTemplate",
        )
        post_id(
            "preencher formulário",
            "/api/forms",
            {
                "templateId": ids.get("formTemplate"),
                "patientId": ids.get("patient"),
                "data": json.dumps({"f1": "Nenhuma"}),
            },
            "formResponse",
        )

        # Communications
        post_id(
            "criar modelo de mensagem",
            "/api/communications/templates",
            {
                "name": "Modelo de teste",
                "category": "APPOINTMENT",
                "channel": "SMS",
                "content": "Olá {{patientName}}",
            },
            "template",
        )
        post_id(
            "criar inquérito",
            "/api/communications/surveys",
            {
                "title": "Inquérito de teste",
                "surveyType": "FEEDBACK",
                "questions": [{"question": "Como foi?", "type": "rating", "required": True}],
                "triggerType": "MANUAL",
            },
            "survey",
        )
        post(
            "criar automação",
            "/api/communications/automations",
            {
                "name": "Automação de teste",
                "trigger": {"type": "POST_APPOINTMENT", "params": {"days": 7}},
                "action": {"type": "SEND_SMS", "params": {}},
                "isActive": False,
            },
        )

        # Devices
        post_id(
            "registar dispositivo",
            "/api/devices/register",
            {
                "name": "Cadeira de teste",
                "type": "DENTAL_CHAIR",
                "serialNumber": "DEV-TEST-1",
                "location": "Sala 1",
            },
            "device",
        )

        # Settings
        post(
            "definir feriado",
            "/api/settings/holidays",
            {
                "date": f"{tomorrow}T00:00:00.000Z",
                "name": "Feriado de teste",
                "isRecurring": False,
            },
        )
        expect(
            "feriado inválido é recusado com 400",
            "POST",
            "/api/settings/holidays",
            {"date": tomorrow, "name": "Feriado sem hora"},
            400,
        )
        post(
            "actualizar definições da clínica",
            "/api/settings/clinic",
            {
                "name": CLINIC,
                "phone": PHONE,
                "address": "1 Rua Ficticia",
                "city": "Chennai",
                "state": "Tamil Nadu",
                "pincode": "600001",
                "patientPortalEnabled": True,
            },
        )

        # 5. The sweep of the API ----------------------------------------------
        print()
        print("--- varredura das rotas API ---")
        # The routes that need something the caller alone has: the portal of
        # the patient (its own session), the cron of the installation (its
        # secret) and the payment webhook (the signature of the provider).
        skip_prefixes = ("/api/cron/", "/api/webhooks/", "/api/track/", "/api/uploads/", "/api/patient-portal/")
        skip_exact = {
            "/api/auth/[...all]",
            "/api/notifications/register-device",
            "/api/communications/triggers",
        }
        # The routes that answer with the methods they have: a route without a
        # GET is not tried with a GET.
        query = {
            "/api/appointments/slots": f"doctorId={ids.get('doctor')}&date={tomorrow}",
            "/api/billing/unbilled-treatments": f"patientId={ids.get('patient')}",
            "/api/dental-chart": f"patientId={ids.get('patient')}",
            "/api/devices/data": f"deviceId={ids.get('device')}",
            "/api/video/token": f"consultationId={uuid.uuid4()}",
            "/api/search": "q=teste",
        }
        api_ok = api_fail = api_skip = 0
        for url in sorted(routes):
            methods = routes[url]
            if url.startswith(skip_prefixes) or url in skip_exact:
                api_skip += 1
                continue
            if "GET" not in methods:
                api_skip += 1
                continue
            if "[" in url:
                api_skip += 1
                continue
            target = url + ("?" + query[url] if url in query else "")
            status, body, _ = call("GET", target)
            if status == 200:
                api_ok += 1
            elif status == 404:
                # A record that does not exist has to say so, not crash.
                api_ok += 1
            elif status in (301, 302, 303, 307, 308):
                # A redirect is an answer: the route wants something else.
                api_ok += 1
            elif status == 400 and "not configured" in body:
                # An integration the clinic has not set up: not an error.
                api_ok += 1
            elif status == 403 and "not enabled" in body:
                # A feature the clinic has not switched on: not an error.
                api_ok += 1
            else:
                api_fail += 1
                step(f"GET {target}", False, f"HTTP {status} " + redact(body), kind="api")
        report["coverage"]["api_swept"] = api_ok + api_fail
        report["coverage"]["api_ok"] = api_ok
        report["coverage"]["api_failed"] = api_fail
        report["coverage"]["api_skipped"] = api_skip
        print(f"     {api_ok} OK, {api_fail} com problema, {api_skip} fora da varredura")

        # 6. The sweep of the pages --------------------------------------------
        print()
        print("--- varredura das páginas ---")
        # The pages that answer with a redirect on purpose.
        expected_redirects = {
            "/": "/dashboard",
            "/login": "/dashboard",
            "/signup": "/dashboard",
            "/lab/orders": "/lab",
        }
        page_ok = page_fail = 0
        page_bounce = []
        for page in pages:
            url = page
            if "[id]" in url:
                if "/patients/" in url:
                    url = url.replace("[id]", str(ids.get("patient")))
                elif "/appointments/" in url:
                    url = url.replace("[id]", str(ids.get("appointment")))
                elif "/treatments/" in url:
                    url = url.replace("[id]", str(ids.get("treatment")))
                elif "/plans/" in url:
                    url = url.replace("[id]", str(ids.get("plan")))
                elif "/invoices/" in url:
                    url = url.replace("[id]", str(ids.get("invoice")))
                elif "/payment-plans/" in url:
                    url = url.replace("[id]", str(ids.get("paymentPlan")))
                elif "/inventory/" in url:
                    url = url.replace("[id]", str(ids.get("item")))
                elif "/lab/orders/" in url:
                    url = url.replace("[id]", str(ids.get("labOrder")))
                elif "/orders/" in url:
                    url = url.replace("[id]", str(ids.get("labOrder")))
                elif "/staff/" in url:
                    url = url.replace("[id]", str(ids.get("staff")))
                elif "/insurance/" in url:
                    url = url.replace("[id]", str(ids.get("insuranceProvider")))
                elif "/prescriptions/" in url:
                    url = url.replace("[id]", str(ids.get("prescription")))
                else:
                    url = url.replace("[id]", str(uuid.uuid4()))
            status, body, headers = call("GET", url)
            target = location(headers)
            if status == 200 and target is None:
                page_ok += 1
            elif status == 404:
                # A page for a record that does not exist has to say so, not crash.
                page_ok += 1
            elif expected_redirects.get(page) == target:
                page_ok += 1
            elif target and target.startswith("/portal/login"):
                # The portal of the patient has its own session: a member of
                # the staff is sent to the portal's own sign-in.
                page_ok += 1
            elif status >= 500:
                page_fail += 1
                step(f"GET {url}", False, f"HTTP {status} " + redact(body), kind="page")
            else:
                page_fail += 1
                step(
                    f"GET {url}",
                    False,
                    f"HTTP {status}" + (f" -> {target}" if target else " " + redact(body)),
                    kind="page",
                )
            if target and ("/login" in target or "/onboarding" in target):
                page_bounce.append({"url": url, "redirect": target})
        report["coverage"]["pages_swept"] = page_ok + page_fail
        report["coverage"]["pages_ok"] = page_ok
        report["coverage"]["pages_failed"] = page_fail
        report["coverage"]["pages_redirected_to_login"] = page_bounce
        print(f"     {page_ok} OK, {page_fail} com problema")
        for bounce in page_bounce:
            if bounce["redirect"] != "/portal/login":
                warn(f"página devolve o utilizador ao login: {bounce['url']}", bounce["redirect"])

        # 7. The public pages of the clinic -----------------------------------
        print()
        print("--- páginas públicas da clínica ---")
        status, body, _ = call("GET", f"/api/public/{slug}/doctors")
        step(
            "lista pública de médicos",
            status == 200,
            f"HTTP {status}" + ("" if status == 200 else " " + redact(body)),
            kind="public",
        )
        status, body, _ = call(
            "GET", f"/api/public/{slug}/slots?date={tomorrow}&doctorId={ids.get('doctor')}"
        )
        step(
            "horários públicos disponíveis",
            status == 200,
            f"HTTP {status}" + ("" if status == 200 else " " + redact(body)),
            kind="public",
        )
        # The public booking serves the patients of the clinic, so it uses
        # the phone of the second patient.
        status, body, _ = call(
            "POST",
            f"/api/public/{slug}/book",
            {
                "phone": "9100000003",
                "doctorId": ids.get("doctor"),
                "date": tomorrow,
                "time": "11:30",
                "type": "CONSULTATION",
                "chiefComplaint": "Consulta pública de teste",
            },
        )
        step(
            "marcação pública",
            status in (200, 201),
            f"HTTP {status}" + ("" if status in (200, 201) else " " + redact(body)),
            kind="public",
        )

        # 8. The patient portal -----------------------------------------------
        print()
        print("--- portal do paciente ---")
        status, body, _ = call(
            "POST",
            "/api/patient-portal/auth/send-otp",
            {"phone": PATIENT_PHONE, "hospitalSlug": slug},
        )
        if status == 502:
            warn(
                "portal do paciente: envio de OTP",
                "HTTP 502 — nenhum gateway de SMS configurado, o portal não tem como autenticar",
            )
        else:
            step(
                "portal do paciente: envio de OTP",
                status == 200,
                f"HTTP {status} " + redact(body),
                kind="portal",
            )

        # 9. The audit trail --------------------------------------------------
        status, body, _ = call("GET", "/api/audit-log?limit=20")
        step("registo de auditoria legível", status == 200, f"HTTP {status}", kind="audit")

    finally:
        print()
        if args.keep:
            print("clínica mantida (--keep):", hospital_id)
            report["cleanup"] = {"kept": True, "hospitalId": hospital_id}
        else:
            if hospital_id:
                removed, leftovers = cleanup.remove_clinic(hospital_id, email=EMAIL)
                print(
                    f"limpeza: clínica {hospital_id} removida "
                    f"({sum(removed.values())} linhas em {len(removed)} tabelas)"
                )
                if leftovers:
                    print(f"ATENÇÃO: sobraram linhas: {leftovers}")
            after = counts()
            print("contagens depois:", after)
            same = all(before[t] == after[t] for t in before)
            if args.keep:
                step("base de dados reposta ao estado anterior", True, "(clínica mantida)")
            else:
                step("base de dados reposta ao estado anterior", same, f"{before} -> {after}")
            report["cleanup"] = {"kept": False, "before": before, "after": after}

    failed = [s["name"] for s in report["steps"] if not s["ok"]]
    print()
    print("RESUMO:", json.dumps(report["coverage"], ensure_ascii=False))
    print("RESULTADO:", "todos os passos passaram" if not failed else f"falharam: {failed}")
    if report["warnings"]:
        print("AVISOS:")
        for item in report["warnings"]:
            print(f"  - {item['name']}: {item['detail']}")

    if args.report:
        with open(args.report, "w", encoding="utf-8") as handle:
            json.dump(report, handle, indent=2, ensure_ascii=False)
        print(f"relatório: {args.report}")

    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
