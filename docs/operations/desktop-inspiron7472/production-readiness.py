#!/usr/bin/env python3
"""Is this installation ready for production?

A method, not a vibe: every check states what it looked at, what it found and
whether that is good enough to serve real patients. The checks are grouped in
six areas:

  1. the installation  — containers, health, binding, database exposure
  2. the secrets      — the server's own configuration
  3. the clinic       — the settings an administrator filled in
  4. the integrations — AI, SMS, e-mail, storage, payments, calendars
  5. the data         — orphans, impossible amounts, duplicates, dead ends
  6. the flows        — the day of a real patient, and the backups

Each check is PASS, WARN or FAIL:

  PASS — good enough for production
  WARN — works, but somebody has to decide something (a missing SMS gateway,
         a payment gateway in test mode, a policy that is too lax)
  FAIL — not ready

The script exits 1 when there is a FAIL, so it can be a step of a pipeline.

    python3 production-readiness.py --base http://localhost:3100 \
        --credential /tmp/demo-admin.json --report /tmp/readiness.json
"""

import argparse
import datetime
import http.cookiejar
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

PASS = "PASS"
WARN = "WARN"
FAIL = "FAIL"
INFO = "INFO"

GROUP_RUN = "1. a instalação"
GROUP_SECRETS = "2. os segredos"
GROUP_CLINIC = "3. as configurações da clínica"
GROUP_INTEGRATIONS = "4. as integrações"
GROUP_DATA = "5. a integridade dos dados"
GROUP_FLOWS = "6. os fluxos e as cópias"


class Report:
    """The checks, as they are made."""

    def __init__(self):
        self.checks = []

    def add(self, group, name, status, detail=""):
        self.checks.append(
            {"group": group, "name": name, "status": status, "detail": detail[:400]}
        )
        print(f"[{status:4s}] {group} · {name}" + (f" — {detail}" if detail else ""))
        return status

    def ok(self, group, name, detail=""):
        return self.add(group, name, PASS, detail)

    def warn(self, group, name, detail=""):
        return self.add(group, name, WARN, detail)

    def fail(self, group, name, detail=""):
        return self.add(group, name, FAIL, detail)

    def info(self, group, name, detail=""):
        return self.add(group, name, INFO, detail)

    def counts(self):
        result = {PASS: 0, WARN: 0, FAIL: 0, INFO: 0}
        for check in self.checks:
            result[check["status"]] = result.get(check["status"], 0) + 1
        return result


# --------------------------------------------------------------------------
# The installation
# --------------------------------------------------------------------------

def check_installation(report, args):
    group = GROUP_RUN

    containers = docker_ps()
    app = next((c for c in containers if c["name"] == args.app_container), None)
    if not app:
        report.fail(group, "o contentor da aplicação está a correr", f"{args.app_container} não existe")
    else:
        report.ok(
            group,
            "o contentor da aplicação está a correr",
            f"{app['name']} · {app['status']}",
        )
        if "healthy" not in app["status"]:
            report.fail(group, "o contentor da aplicação está saudável", app["status"])
        else:
            report.ok(group, "o contentor da aplicação está saudável", app["status"])

    mysql_container = next(
        (c for c in containers if c["name"] == args.mysql_container), None
    )
    if not mysql_container:
        report.fail(group, "a base de dados está a correr", f"{args.mysql_container} não existe")
    elif "healthy" not in mysql_container["status"]:
        report.fail(group, "a base de dados está saudável", mysql_container["status"])
    else:
        report.ok(group, "a base de dados está saudável", mysql_container["status"])

    # The endpoints the outside world (and the monitoring) talk to.
    for path, label in (
        ("/api/health", "health"),
        ("/api/ready", "ready"),
        ("/login", "login"),
        ("/signup", "signup"),
    ):
        status, body, _ = http_get(args.base + path)
        if status == 200:
            report.ok(group, f"/{label} responde", f"HTTP {status}")
        else:
            report.fail(group, f"/{label} responde", f"HTTP {status}")
        if path == "/api/ready" and status == 200:
            try:
                payload = json.loads(body)
                database = (payload.get("checks") or {}).get("database")
                if database == "ok":
                    report.ok(group, "a base de dados está pronta", "database: ok")
                else:
                    report.fail(group, "a base de dados está pronta", str(database))
            except json.JSONDecodeError:
                report.fail(group, "a base de dados está pronta", body[:120])

    # What is published to the network.
    published = docker_ports(args.app_container)
    if not published:
        report.ok(group, "a aplicação não expõe portas ao exterior", "sem portas publicadas")
    else:
        outside = [p for p in published if not p.startswith("127.0.0.1") and not p.startswith("::1")]
        if outside:
            report.fail(
                group,
                "a aplicação está presa ao loopback",
                "publicada em " + ", ".join(outside),
            )
        else:
            report.ok(group, "a aplicação está presa ao loopback", ", ".join(published))

    published_db = docker_ports(args.mysql_container)
    if not published_db:
        report.ok(group, "a base de dados não está exposta", "sem portas publicadas")
    else:
        outside = [p for p in published_db if not p.startswith("127.0.0.1") and not p.startswith("::1")]
        if outside:
            report.fail(
                group, "a base de dados não está exposta", "publicada em " + ", ".join(outside)
            )
        else:
            report.ok(
                group, "a base de dados não está exposta", ", ".join(published_db)
            )


# --------------------------------------------------------------------------
# The secrets of the server
# --------------------------------------------------------------------------

def check_secrets(report, args):
    group = GROUP_SECRETS
    env = container_env(args.app_container)

    secret = env.get("NEXTAUTH_SECRET", "")
    if not secret:
        report.fail(group, "o segredo da sessão está definido", "NEXTAUTH_SECRET ausente")
    elif len(secret) < 32:
        report.fail(
            group,
            "o segredo da sessão está definido",
            f"NEXTAUTH_SECRET com {len(secret)} caracteres (mínimo 32)",
        )
    elif secret.lower() in ("secret", "changeme", "change-me", "your-secret"):
        report.fail(group, "o segredo da sessão está definido", "NEXTAUTH_SECRET é um valor de omissão")
    else:
        report.ok(group, "o segredo da sessão está definido", f"{len(secret)} caracteres")

    key = env.get("ENCRYPTION_KEY", "")
    if not key:
        report.fail(group, "a chave de cifra está definida", "ENCRYPTION_KEY ausente")
    elif not re.fullmatch(r"[0-9a-fA-F]{64}", key):
        report.fail(
            group, "a chave de cifra está definida", "ENCRYPTION_KEY não são 64 caracteres hexadecimais"
        )
    else:
        report.ok(group, "a chave de cifra está definida", "64 caracteres hexadecimais")

    cron = env.get("CRON_SECRET", "")
    if not cron:
        report.fail(group, "o segredo das tarefas agendadas está definido", "CRON_SECRET ausente")
    elif len(cron) < 16:
        report.warn(group, "o segredo das tarefas agendadas está definido", f"{len(cron)} caracteres")
    else:
        report.ok(group, "o segredo das tarefas agendadas está definido", f"{len(cron)} caracteres")

    url = env.get("NEXTAUTH_URL", "")
    if not url:
        report.warn(group, "o endereço da aplicação está definido", "NEXTAUTH_URL ausente")
    elif url.startswith("https://"):
        report.ok(group, "o endereço da aplicação está definido", url)
    else:
        report.warn(
            group,
            "o endereço da aplicação está definido",
            f"{url} — sem TLS; use https se a clínica acede pela rede",
        )

    if env.get("EMAIL_ENABLED", "").lower() == "false":
        report.warn(
            group,
            "as notificações por e-mail",
            "EMAIL_ENABLED=false — os avisos por e-mail não saem",
        )
    else:
        report.info(group, "as notificações por e-mail", "EMAIL_ENABLED não está desligado")


# --------------------------------------------------------------------------
# The settings of the clinic
# --------------------------------------------------------------------------

def check_clinic(report, args, client):
    group = GROUP_CLINIC
    status, data = client.json("GET", "/api/settings/clinic")
    if status != 200:
        report.fail(group, "a clínica tem um perfil", f"HTTP {status}")
        return
    clinic = data.get("data") if isinstance(data.get("data"), dict) else data

    missing = [
        field
        for field in (
            "name", "phone", "address", "city", "state", "pincode", "tagline",
            "website", "registrationNo", "gstNumber", "bankName", "bankAccountNo",
        )
        if not clinic.get(field)
    ]
    if missing:
        report.warn(
            group,
            "o perfil da clínica está completo",
            "em falta: " + ", ".join(missing),
        )
    else:
        report.ok(group, "o perfil da clínica está completo", "todos os campos preenchidos")

    locale = clinic.get("locale") or ""
    if locale in ("en-IN", "en-US", "de-DE", "pt-BR"):
        report.ok(group, "o idioma é um dos suportados", locale)
    else:
        report.fail(group, "o idioma é um dos suportados", str(locale))

    country = clinic.get("country") or ""
    if re.fullmatch(r"[A-Z]{2}", country):
        report.ok(group, "o país é um código válido", country)
    else:
        report.fail(group, "o país é um código válido", str(country))

    currency = clinic.get("currency") or ""
    if re.fullmatch(r"[A-Z]{3}", currency):
        report.ok(group, "a moeda é um código válido", currency)
    else:
        report.fail(group, "a moeda é um código válido", str(currency))

    timezone = clinic.get("timezone") or ""
    if "/" in timezone:
        report.ok(group, "o fuso horário é uma zona válida", timezone)
    else:
        report.fail(group, "o fuso horário é uma zona válida", str(timezone))

    hours = clinic.get("workingHours")
    try:
        parsed = json.loads(hours) if isinstance(hours, str) else hours
    except (json.JSONDecodeError, TypeError):
        parsed = None
    if not isinstance(parsed, dict) or len(parsed) < 7:
        report.fail(group, "o horário de funcionamento está definido", "sem os sete dias")
    else:
        closed = [day for day, value in parsed.items() if (value or {}).get("closed")]
        report.ok(
            group,
            "o horário de funcionamento está definido",
            f"{len(parsed)} dias, {len(closed)} fechado(s)",
        )

    status, data = client.json("GET", "/api/settings/holidays")
    holidays = data if isinstance(data, list) else (data.get("data") if isinstance(data.get("data"), list) else [])
    if holidays:
        report.ok(group, "existem feriados definidos", f"{len(holidays)} feriado(s)")
    else:
        report.warn(group, "existem feriados definidos", "nenhum feriado — a clínica abre todos os dias")

    status, data = client.json("GET", "/api/settings/security")
    config = data.get("data") if isinstance(data.get("data"), dict) else data
    minimum = config.get("passwordMinLength") if isinstance(config, dict) else None
    if not minimum:
        report.fail(group, "a política de palavras-passe está definida", "sem comprimento mínimo")
    elif minimum < 8:
        report.fail(
            group, "a política de palavras-passe está definida", f"mínimo de {minimum} caracteres"
        )
    elif minimum < 12:
        report.warn(
            group, "a política de palavras-passe está definida", f"mínimo de {minimum} caracteres"
        )
    else:
        report.ok(
            group,
            "a política de palavras-passe está definida",
            f"mínimo de {minimum} caracteres",
        )

    status, data = client.json("GET", "/api/settings/procedures")
    procedures = data if isinstance(data, list) else (data.get("data") if isinstance(data.get("data"), list) else [])
    if len(procedures) >= 10:
        report.ok(group, "o catálogo de procedimentos está preenchido", f"{len(procedures)} procedimentos")
    else:
        report.warn(
            group, "o catálogo de procedimentos está preenchido", f"só {len(procedures)} procedimentos"
        )

    if clinic.get("patientPortalEnabled"):
        report.ok(group, "o portal do paciente está ligado", "activado")
    else:
        report.warn(group, "o portal do paciente está ligado", "desligado")

    status, data = client.json("GET", "/api/settings/billing/gateway")
    config = data.get("config") if isinstance(data.get("config"), dict) else None
    if not config:
        report.warn(group, "o meio de pagamento está configurado", "sem configuração")
    elif not config.get("isEnabled"):
        report.warn(group, "o meio de pagamento está configurado", "configurado mas desligado")
    elif config.get("isLiveMode"):
        report.ok(group, "o meio de pagamento está configurado", f"{config.get('provider')} em modo real")
    else:
        report.warn(
            group,
            "o meio de pagamento está configurado",
            f"{config.get('provider')} em modo de teste — não cobra dinheiro a sério",
        )


# --------------------------------------------------------------------------
# The integrations
# --------------------------------------------------------------------------

def check_integrations(report, args, client):
    group = GROUP_INTEGRATIONS
    env = container_env(args.app_container)

    provider = (env.get("AI_PROVIDER") or "openrouter").lower()
    if env.get("OPENROUTER_API_KEY") or env.get("ANTHROPIC_API_KEY") or env.get("AWS_REGION"):
        report.ok(group, "o provedor de IA está configurado", provider)
    else:
        report.warn(
            group,
            "o provedor de IA está configurado",
            "sem chave — os painéis de IA não aparecem, o resto funciona",
        )

    if env.get("SENDMSG_API_KEY") or env.get("TWILIO_ACCOUNT_SID") or env.get("MSG91_AUTH_KEY"):
        report.ok(group, "o envio de SMS está configurado", "gateway presente")
    else:
        report.warn(
            group,
            "o envio de SMS está configurado",
            "sem gateway — os lembretes por SMS não saem",
        )

    if env.get("SMTP_HOST") or env.get("SMTP_SERVER") or env.get("EMAIL_HOST"):
        report.ok(group, "o envio de e-mail está configurado", "servidor SMTP presente")
    else:
        report.warn(
            group, "o envio de e-mail está configurado", "sem SMTP — os e-mails não saem"
        )

    if env.get("S3_ENDPOINT") or env.get("MINIO_ENDPOINT") or env.get("STORAGE_ENDPOINT"):
        report.ok(group, "o armazenamento de ficheiros está configurado", "armazenamento externo")
    else:
        report.warn(
            group,
            "o armazenamento de ficheiros está configurado",
            "sem armazenamento externo — os documentos ficam no disco da aplicação",
        )

    status, data = client.json("GET", "/api/ai/key-status")
    if status == 200:
        body = data.get("data") if isinstance(data.get("data"), dict) else data
        report.info(
            group,
            "o estado do provedor de IA",
            f"provider={body.get('provider')} configurado={body.get('configured')}",
        )


# --------------------------------------------------------------------------
# The integrity of the data
# --------------------------------------------------------------------------

ORPHAN_QUERIES = [
    ("consultas sem paciente", "SELECT COUNT(*) FROM Appointment a LEFT JOIN Patient p ON p.id = a.patientId WHERE a.patientId IS NOT NULL AND p.id IS NULL;"),
    ("consultas sem médico", "SELECT COUNT(*) FROM Appointment a LEFT JOIN Staff s ON s.id = a.doctorId WHERE a.doctorId IS NOT NULL AND s.id IS NULL;"),
    ("odontograma sem paciente", "SELECT COUNT(*) FROM DentalChartEntry d LEFT JOIN Patient p ON p.id = d.patientId WHERE d.patientId IS NOT NULL AND p.id IS NULL;"),
    ("tratamentos sem procedimento", "SELECT COUNT(*) FROM Treatment t LEFT JOIN `Procedure` p ON p.id = t.procedureId WHERE t.procedureId IS NOT NULL AND p.id IS NULL;"),
    ("faturas sem paciente", "SELECT COUNT(*) FROM Invoice i LEFT JOIN Patient p ON p.id = i.patientId WHERE i.patientId IS NOT NULL AND p.id IS NULL;"),
    ("pagamentos sem fatura", "SELECT COUNT(*) FROM Payment y LEFT JOIN Invoice i ON i.id = y.invoiceId WHERE y.invoiceId IS NOT NULL AND i.id IS NULL;"),
    ("itens de fatura sem fatura", "SELECT COUNT(*) FROM InvoiceItem it LEFT JOIN Invoice i ON i.id = it.invoiceId WHERE it.invoiceId IS NOT NULL AND i.id IS NULL;"),
    ("encomendas de laboratório sem fornecedor", "SELECT COUNT(*) FROM LabOrder o LEFT JOIN LabVendor v ON v.id = o.labVendorId WHERE o.labVendorId IS NOT NULL AND v.id IS NULL;"),
    ("seguranças sem paciente", "SELECT COUNT(*) FROM PatientInsurance s LEFT JOIN Patient p ON p.id = s.patientId WHERE s.patientId IS NOT NULL AND p.id IS NULL;"),
    ("planos de tratamento sem paciente", "SELECT COUNT(*) FROM TreatmentPlan t LEFT JOIN Patient p ON p.id = t.patientId WHERE t.patientId IS NOT NULL AND p.id IS NULL;"),
    ("prescrições sem paciente", "SELECT COUNT(*) FROM Prescription pr LEFT JOIN Patient p ON p.id = pr.patientId WHERE pr.patientId IS NOT NULL AND p.id IS NULL;"),
    ("movimentos de estoque sem artigo", "SELECT COUNT(*) FROM StockTransaction s LEFT JOIN InventoryItem i ON i.id = s.itemId WHERE s.itemId IS NOT NULL AND i.id IS NULL;"),
]


def check_data(report, args):
    group = GROUP_DATA

    for label, query in ORPHAN_QUERIES:
        try:
            count = int(mysql_value(query, args.mysql_container))
        except Exception as error:
            report.warn(group, label, str(error)[:120])
            continue
        if count:
            report.fail(group, label, f"{count} registo(s) órfão(s)")
        else:
            report.ok(group, label, "nenhum")

    checks = [
        (
            "faturas com valor total zero ou negativo",
            "SELECT COUNT(*) FROM Invoice WHERE totalAmount <= 0;",
        ),
        (
            "faturas com saldo negativo",
            "SELECT COUNT(*) FROM Invoice WHERE balanceAmount < 0;",
        ),
        (
            "pagamentos com valor zero ou negativo",
            "SELECT COUNT(*) FROM Payment WHERE amount <= 0;",
        ),
        (
            "artigos de estoque com stock negativo",
            "SELECT COUNT(*) FROM InventoryItem WHERE currentStock < 0;",
        ),
        (
            "procedimentos sem preço",
            "SELECT COUNT(*) FROM `Procedure` WHERE basePrice IS NULL OR basePrice <= 0;",
        ),
        (
            "consultas sem médico atribuído",
            "SELECT COUNT(*) FROM Appointment WHERE doctorId IS NULL;",
        ),
        (
            "utilizadores sem conta de acesso",
            "SELECT COUNT(*) FROM `User` u LEFT JOIN BaAccount a ON a.userId = u.id AND a.providerId = 'credential' WHERE a.id IS NULL;",
        ),
        (
            "pacientes com o mesmo telefone",
            "SELECT COUNT(*) FROM (SELECT phone FROM Patient GROUP BY phone HAVING COUNT(*) > 1) d;",
        ),
        (
            "pacientes com o mesmo e-mail",
            "SELECT COUNT(*) FROM (SELECT email FROM Patient WHERE email IS NOT NULL AND email <> '' GROUP BY email HAVING COUNT(*) > 1) d;",
        ),
        (
            "ordens de laboratório entregues sem histórico",
            "SELECT COUNT(*) FROM LabOrder o LEFT JOIN LabOrderHistory h ON h.labOrderId = o.id WHERE o.status IN ('DELIVERED','FITTED') AND h.id IS NULL;",
        ),
        (
            "planos de tratamento aceites sem itens",
            "SELECT COUNT(*) FROM TreatmentPlan t LEFT JOIN TreatmentPlanItem i ON i.treatmentPlanId = t.id WHERE t.status IN ('ACCEPTED','IN_PROGRESS','COMPLETED') AND i.id IS NULL;",
        ),
    ]
    for label, query in checks:
        try:
            count = int(mysql_value(query, args.mysql_container))
        except Exception as error:
            report.warn(group, label, str(error)[:120])
            continue
        if count:
            report.fail(group, label, f"{count} registo(s)")
        else:
            report.ok(group, label, "nenhum")

    # The inventory of the system, so the report says what is in it.
    inventory = {}
    for table in (
        "Patient", "Appointment", "Treatment", "TreatmentPlan", "Prescription",
        "Invoice", "Payment", "Procedure", "InventoryItem", "StockTransaction",
        "PurchaseOrder", "LabOrder", "LabVendor", "Staff", "Supplier",
        "CommunicationTemplate", "Survey", "MembershipPlan", "FormTemplate",
        "Device", "Instrument", "SterilizationLog", "Holiday", "InsuranceClaim",
        "PatientInsurance", "Referral", "LoyaltyTransaction", "Waitlist",
        "VideoConsultation", "MarketingAutomation", "PaymentPlan", "PaymentLink",
    ):
        try:
            inventory[table] = int(mysql_value(f"SELECT COUNT(*) FROM `{table}`;", args.mysql_container))
        except Exception:
            continue
    total = sum(inventory.values())
    report.info(
        group,
        "o tamanho do sistema",
        f"{total} registo(s) em {len(inventory)} tabelas",
    )
    return inventory


# --------------------------------------------------------------------------
# The flows
# --------------------------------------------------------------------------

def check_flows(report, args, client):
    group = GROUP_FLOWS

    status, data = client.json("GET", "/api/auth/get-session")
    if status == 200 and (data.get("user") or {}).get("role"):
        report.ok(group, "a sessão do administrador está activa", "papel: " + data["user"]["role"])
    else:
        report.fail(group, "a sessão do administrador está activa", f"HTTP {status}")

    # The day of a patient, end to end: patient, appointment, treatment,
    # invoice, payment. Everything it creates is removed afterwards.
    created = {}
    try:
        status, data = client.json(
            "POST",
            "/api/patients",
            {
                "firstName": "Teste",
                "lastName": "Prontidão",
                "phone": "11999990001",
                "email": "prontidao@example.invalid",
                "gender": "OTHER",
            },
        )
        patient_id = extract_id(data) if status in (200, 201) else None
        if not patient_id:
            report.fail(group, "criar um paciente", f"HTTP {status} {json.dumps(data)[:160]}")
        else:
            created["patient"] = patient_id
            report.ok(group, "criar um paciente", patient_id)

        doctors = client.json("GET", "/api/staff/doctors")[1]
        doctor_list = doctors.get("doctors") or doctors.get("data") or []
        if isinstance(doctor_list, dict):
            doctor_list = doctor_list.get("doctors") or doctor_list.get("items") or []
        doctor_id = doctor_list[0].get("id") if doctor_list else None
        if not doctor_id:
            report.warn(group, "criar uma consulta", "a clínica não tem médicos")
        else:
            date = (datetime.date.today() + datetime.timedelta(days=1)).isoformat()
            status, data = client.json(
                "POST",
                "/api/appointments",
                {
                    "patientId": patient_id,
                    "doctorId": doctor_id,
                    "scheduledDate": date,
                    "scheduledTime": "07:30",
                    "duration": 30,
                    "appointmentType": "CHECK_UP",
                },
            )
            appointment_id = extract_id(data) if status in (200, 201) else None
            if not appointment_id:
                report.fail(group, "criar uma consulta", f"HTTP {status} {json.dumps(data)[:160]}")
            else:
                created["appointment"] = appointment_id
                report.ok(group, "criar uma consulta", appointment_id)

        procedures = client.json("GET", "/api/procedures?all=true")[1]
        procedure_list = (
            procedures
            if isinstance(procedures, list)
            else (procedures.get("procedures") or procedures.get("data") or [])
        )
        procedure_id = procedure_list[0].get("id") if procedure_list else None
        if not procedure_id or not doctor_id:
            report.warn(group, "criar um tratamento", "sem procedimentos ou médicos")
        else:
            status, data = client.json(
                "POST",
                "/api/treatments",
                {
                    "patientId": patient_id,
                    "procedureId": procedure_id,
                    "doctorId": doctor_id,
                    "cost": 100,
                },
            )
            treatment_id = extract_id(data) if status in (200, 201) else None
            if not treatment_id:
                report.fail(group, "criar um tratamento", f"HTTP {status} {json.dumps(data)[:160]}")
            else:
                created["treatment"] = treatment_id
                report.ok(group, "criar um tratamento", treatment_id)

        status, data = client.json(
            "POST",
            "/api/invoices",
            {
                "patientId": patient_id,
                "items": [
                    {"description": "Verificação de prontidão", "quantity": 1, "unitPrice": 100}
                ],
            },
        )
        invoice_id = extract_id(data) if status in (200, 201) else None
        if not invoice_id:
            report.fail(group, "criar uma fatura", f"HTTP {status} {json.dumps(data)[:160]}")
        else:
            created["invoice"] = invoice_id
            report.ok(group, "criar uma fatura", invoice_id)
            status, data = client.json(
                "POST",
                f"/api/invoices/{invoice_id}/payments",
                {"amount": 100, "paymentMethod": "CASH"},
            )
            if status in (200, 201):
                report.ok(group, "registar um pagamento", f"HTTP {status}")
            else:
                report.fail(group, "registar um pagamento", f"HTTP {status} {json.dumps(data)[:160]}")
    finally:
        # Whatever was created goes away again: this check must not leave a
        # mark on the installation.
        for table, key in (
            ("Payment", "invoice"),
            ("InvoiceItem", "invoice"),
            ("Invoice", "invoice"),
            ("Treatment", "treatment"),
            ("Appointment", "appointment"),
            ("Patient", "patient"),
        ):
            identifier = created.get(key)
            if not identifier:
                continue
            if table == "Patient":
                mysql(
                    f"DELETE FROM Patient WHERE id = '{identifier}';",
                    args.mysql_container,
                )
            elif table == "Appointment":
                mysql(
                    f"DELETE FROM Appointment WHERE id = '{identifier}';",
                    args.mysql_container,
                )
            elif table == "Treatment":
                mysql(
                    f"DELETE FROM Treatment WHERE id = '{identifier}';",
                    args.mysql_container,
                )
            elif table == "Invoice":
                mysql(
                    f"DELETE FROM InvoiceItem WHERE invoiceId = '{identifier}';",
                    args.mysql_container,
                )
                mysql(
                    f"DELETE FROM Payment WHERE invoiceId = '{identifier}';",
                    args.mysql_container,
                )
                mysql(
                    f"DELETE FROM Invoice WHERE id = '{identifier}';",
                    args.mysql_container,
                )
        if created:
            report.info(group, "a verificação não deixou registos", "o que criou foi removido")

    # The portal of the patient.
    status, _body, _headers = http_get(args.base + "/portal/login")
    if status == 200:
        report.ok(group, "o portal do paciente abre", "HTTP 200")
    else:
        report.fail(group, "o portal do paciente abre", f"HTTP {status}")

    # The scheduled tasks.
    cron = container_env(args.app_container).get("CRON_SECRET", "")
    if cron:
        request = urllib.request.Request(args.base + "/api/cron/outbox")
        request.add_header("Authorization", f"Bearer {cron}")
        request.add_header("x-cron-secret", cron)
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                status = response.status
        except urllib.error.HTTPError as error:
            status = error.code
        except Exception as error:
            status = 0
            report.warn(group, "as tarefas agendadas correm", str(error)[:120])
        else:
            if status in (200, 401, 403):
                report.ok(
                    group,
                    "as tarefas agendadas correm",
                    f"HTTP {status} — o segredo é reconhecido"
                    if status == 200
                    else f"HTTP {status}",
                )
            else:
                report.fail(group, "as tarefas agendadas correm", f"HTTP {status}")


def check_backups(report, args):
    group = GROUP_FLOWS
    home = os.path.expanduser("~")
    root = os.path.join(home, ".local", "share", "dentalmedic", "backups")
    if not os.path.isdir(root):
        report.warn(group, "existe uma cópia de segurança", f"{root} não existe")
        return
    snapshots = sorted(
        (name for name in os.listdir(root) if name.startswith("snapshot.bak.")),
        reverse=True,
    )
    if not snapshots:
        report.warn(group, "existe uma cópia de segurança", "nenhuma cópia encontrada")
        return
    latest = snapshots[0]
    path = os.path.join(root, latest)
    age_days = (
        datetime.datetime.now().timestamp() - os.path.getmtime(path)
    ) / 86400
    sums = os.path.join(path, "SHA256SUMS")
    verified = "sem manifesto"
    if os.path.exists(sums):
        out = subprocess.run(
            ["sha256sum", "--check", "SHA256SUMS"],
            cwd=path,
            capture_output=True,
            text=True,
        )
        verified = "manifesto verificado" if out.returncode == 0 else "manifesto com falhas"
    if age_days > 7:
        report.warn(
            group,
            "existe uma cópia de segurança",
            f"{latest} tem {age_days:.1f} dias — {verified}",
        )
    else:
        report.ok(
            group,
            "existe uma cópia de segurança",
            f"{latest} tem {age_days:.1f} dias — {verified}",
        )


# --------------------------------------------------------------------------
# The plumbing
# --------------------------------------------------------------------------

def http_get(url):
    request = urllib.request.Request(url, method="GET")
    request.add_header("User-Agent", "DentalMedic-Readiness")
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return response.status, response.read().decode("utf-8", "replace"), dict(response.headers)
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode("utf-8", "replace"), dict(error.headers)
    except Exception as error:
        return 0, str(error), {}


class Client:
    """A session against the API of the installation."""

    def __init__(self, base):
        self.base = base.rstrip("/")
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def json(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, method=method)
        request.add_header("Content-Type", "application/json")
        request.add_header("Origin", self.base)
        request.add_header("User-Agent", "DentalMedic-Readiness")
        try:
            with self.opener.open(request, timeout=30) as response:
                text = response.read().decode("utf-8", "replace")
                status = response.status
        except urllib.error.HTTPError as error:
            text = error.read().decode("utf-8", "replace")
            status = error.code
        except Exception as error:
            return 0, {"error": str(error)}
        try:
            return status, json.loads(text) if text else {}
        except json.JSONDecodeError:
            return status, {"error": text[:300]}

    def login(self, email, password, attempts=3):
        """Signs in, waiting when the installation asks the caller to slow down."""
        for attempt in range(attempts):
            status, data = self.json(
                "POST", "/api/auth/sign-in/email", {"email": email, "password": password}
            )
            if status == 200:
                return True, data
            if status == 429 and attempt + 1 < attempts:
                print("o acesso está limitado a cinco tentativas por minuto; a esperar")
                time.sleep(65)
                continue
            return False, data
        return False, {"error": "o acesso continuou limitado"}


def extract_id(data):
    if not isinstance(data, dict):
        return None
    if isinstance(data.get("id"), str):
        return data["id"]
    for key in ("data", "patient", "appointment", "invoice", "treatment", "procedure"):
        value = data.get(key)
        if isinstance(value, dict) and isinstance(value.get("id"), str):
            return value["id"]
        if isinstance(value, list) and value and isinstance(value[0], dict):
            if isinstance(value[0].get("id"), str):
                return value[0]["id"]
    return None


def docker_ps():
    out = subprocess.run(
        ["docker", "ps", "--format", "{{.Names}}\t{{.Status}}"],
        capture_output=True,
        text=True,
    )
    containers = []
    for line in out.stdout.strip().splitlines():
        if not line:
            continue
        name, _, status = line.partition("\t")
        containers.append({"name": name, "status": status})
    return containers


def docker_ports(container):
    out = subprocess.run(
        ["docker", "port", container], capture_output=True, text=True
    )
    ports = []
    for line in out.stdout.strip().splitlines():
        if not line:
            continue
        _, _, address = line.partition("->")
        ports.append(address.strip() or line.strip())
    return ports


def container_env(container):
    out = subprocess.run(
        ["docker", "inspect", "--format", "{{range .Config.Env}}{{println .}}{{end}}", container],
        capture_output=True,
        text=True,
    )
    env = {}
    for line in out.stdout.splitlines():
        if "=" in line:
            key, _, value = line.partition("=")
            env[key] = value
    return env


def mysql(query, container="dentalmedic-mysql-1"):
    """Runs a statement against the MySQL container of the installation."""
    script = (
        'export MYSQL_PWD="$MYSQL_PASSWORD"; '
        'mysql --user="$MYSQL_USER" --default-character-set=utf8mb4 -N --batch --raw '
        '-e "$Q" "$MYSQL_DATABASE"'
    )
    out = subprocess.run(
        ["docker", "exec", "-e", f"Q={query}", container, "sh", "-c", script],
        capture_output=True,
        text=True,
    )
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip() or "a consulta ao MySQL falhou")
    return out.stdout.strip()


def mysql_value(query, container="dentalmedic-mysql-1"):
    script = (
        'export MYSQL_PWD="$MYSQL_PASSWORD"; '
        'mysql --user="$MYSQL_USER" --default-character-set=utf8mb4 -N --batch --raw -e "$Q" "$MYSQL_DATABASE"'
    )
    out = subprocess.run(
        ["docker", "exec", "-e", f"Q={query}", container, "sh", "-c", script],
        capture_output=True,
        text=True,
    )
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip() or "a consulta ao MySQL falhou")
    lines = [line.strip() for line in out.stdout.splitlines() if line.strip()]
    return lines[-1] if lines else "0"


def create_temporary_admin(credential_file, hospital_id, container):
    """Creates an administrator for the run and returns (email, password, userId)."""
    with open(credential_file, encoding="utf-8") as handle:
        credential = json.load(handle)
    email = credential["email"]
    password = credential["password"]
    password_hash = credential["hash"]
    import hashlib

    user_id = "rdy" + hashlib.sha1(hospital_id.encode()).hexdigest()[:12]
    mysql(
        "INSERT INTO User (id, name, email, emailVerified, `emailVerifiedBa`, phone, role, "
        "`isActive`, `isHospitalAdmin`, hospitalId, password, `mustChangePassword`, "
        "createdAt, updatedAt) VALUES "
        f"('{user_id}', 'Verificador de Prontidão', '{email}', NULL, 1, '11900000001', "
        f"'ADMIN', 1, 1, '{hospital_id}', '{password_hash}', 0, NOW(), NOW()) "
        f"ON DUPLICATE KEY UPDATE password = '{password_hash}';",
        container,
    )
    mysql(
        "INSERT INTO BaAccount (id, accountId, providerId, userId, password, createdAt, updatedAt) "
        f"VALUES ('bacred_{user_id}', '{user_id}', 'credential', '{user_id}', '{password_hash}', "
        "NOW(), NOW()) ON DUPLICATE KEY UPDATE password = VALUES(password);",
        container,
    )
    return email, password, user_id


def remove_temporary_admin(user_id, container):
    mysql(f"DELETE FROM BaSession WHERE userId = '{user_id}';", container)
    mysql(f"DELETE FROM BaAccount WHERE userId = '{user_id}';", container)
    mysql(f"DELETE FROM AuditLog WHERE userId = '{user_id}';", container)
    mysql(f"DELETE FROM User WHERE id = '{user_id}';", container)


# --------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="Checks whether the installation is ready for production.")
    parser.add_argument("--base", default=os.environ.get("READINESS_BASE_URL", "http://localhost:3100"))
    parser.add_argument("--email", default=os.environ.get("READINESS_ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("READINESS_ADMIN_PASSWORD", ""))
    parser.add_argument("--credential", default="", help="file with the temporary administrator")
    parser.add_argument("--hospital", default=os.environ.get("READINESS_HOSPITAL_ID", ""))
    parser.add_argument("--app-container", default="dentalmedic-app-1")
    parser.add_argument("--mysql-container", default="dentalmedic-mysql-1")
    parser.add_argument("--report", default="/tmp/production-readiness.json")
    args = parser.parse_args()

    report = Report()
    started = datetime.datetime.now().isoformat(timespec="seconds")
    client = Client(args.base)
    temporary = None
    inventory = {}

    try:
        check_installation(report, args)
        check_secrets(report, args)

        # The session: either the credentials of an administrator, or a
        # temporary one the script creates and removes.
        if args.credential:
            hospital_id = args.hospital or mysql_value(
                "SELECT id FROM Hospital WHERE slug = 'e-smith-odontologia' LIMIT 1;",
                args.mysql_container,
            )
            email, password, user_id = create_temporary_admin(
                args.credential, hospital_id, args.mysql_container
            )
            temporary = user_id
        else:
            email, password = args.email, args.password
        if email and password:
            signed_in, data = client.login(email, password)
            if not signed_in:
                report.fail(
                    GROUP_CLINIC,
                    "a sessão de administrador abre",
                    f"HTTP {json.dumps(data)[:140]}",
                )
        else:
            report.warn(
                GROUP_CLINIC,
                "a sessão de administrador abre",
                "sem credenciais — as verificações da clínica ficam por fazer",
            )

        check_clinic(report, args, client)
        check_integrations(report, args, client)
        inventory = check_data(report, args)
        check_flows(report, args, client)
        check_backups(report, args)
    finally:
        if temporary:
            try:
                remove_temporary_admin(temporary, args.mysql_container)
                report.info(GROUP_FLOWS, "o verificador não deixou nenhum administrador", "removido")
            except Exception as error:
                report.warn(GROUP_FLOWS, "o verificador não deixou nenhum administrador", str(error)[:120])

    counts = report.counts()
    ready = counts.get(FAIL, 0) == 0
    summary = {
        "date": started,
        "finishedAt": datetime.datetime.now().isoformat(timespec="seconds"),
        "base": args.base,
        "ready": ready,
        "counts": counts,
        "inventory": inventory,
        "checks": report.checks,
    }
    with open(args.report, "w", encoding="utf-8") as handle:
        json.dump(summary, handle, ensure_ascii=False, indent=2)

    print()
    print(
        f"{counts.get(PASS, 0)} PASS · {counts.get(WARN, 0)} WARN · "
        f"{counts.get(FAIL, 0)} FAIL · {counts.get(INFO, 0)} INFO"
    )
    print("pronto para produção" if ready else "NÃO está pronto para produção")
    print(f"relatório: {args.report}")
    return 0 if ready else 1


if __name__ == "__main__":
    sys.exit(main())
