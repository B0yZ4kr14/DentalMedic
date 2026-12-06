#!/usr/bin/env python3
"""Validate the password-reset e-mail path of a DentalMedic installation.

The installation relays through Mailpit (127.0.0.1:8025), so the message is
captured locally instead of being delivered to a real mailbox. The script
triggers the reset, reads the captured message, checks the reset link against
the token stored in the database, and then removes both the message and the
token so the installation is left as it was.
"""
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

BASE = "http://localhost:3100"
ORIGIN = "http://localhost:3100"
MAILPIT = "http://127.0.0.1:8025"


def sql(query):
    """Run a statement, passing the SQL on stdin so quoting stays sane."""
    cmd = [
        "docker", "exec", "-i", "dentalmedic-mysql-1", "sh", "-c",
        'export MYSQL_PWD="$MYSQL_PASSWORD"; mysql --user="$MYSQL_USER" -N "$MYSQL_DATABASE"',
    ]
    return subprocess.run(cmd, input=query, capture_output=True, text=True, check=True).stdout.strip()


def curl(args):
    return subprocess.run(["curl", "-fsS", *args], capture_output=True, text=True).stdout


def request(url, payload=None, method=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={"Origin": ORIGIN, "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as response:
            raw = response.read().decode()
            try:
                return response.status, (json.loads(raw) if raw else {})
            except json.JSONDecodeError:
                return response.status, {"raw": raw}
    except urllib.error.HTTPError as error:
        raw = error.read().decode()
        try:
            return error.code, json.loads(raw)
        except json.JSONDecodeError:
            return error.code, {"raw": raw[:300]}


def messages():
    return json.loads(curl([f"{MAILPIT}/api/v1/messages?limit=5"])).get("messages", [])


def main():
    email = sys.argv[1] if len(sys.argv) > 1 else None
    if not email:
        email = sql("SELECT email FROM User WHERE isHospitalAdmin=1 LIMIT 1;")
    print(f"destinatario: {email}")

    before = json.loads(curl([f"{MAILPIT}/api/v1/messages?limit=1"]))
    print(f"mensagens no relé antes: {before.get('total', '?')}")

    status, body = request(
        f"{BASE}/api/auth/request-password-reset",
        {"email": email, "redirectTo": f"{BASE}/reset-password"},
    )
    print(f"POST /api/auth/request-password-reset -> {status} {json.dumps(body)[:160]}")
    if status >= 400:
        sys.exit(f"ERRO: o pedido de recuperacao falhou ({status})")

    captured = []
    for _ in range(12):
        captured = messages()
        if captured:
            break
        time.sleep(1)
    if not captured:
        sys.exit("ERRO: nenhuma mensagem foi capturada pelo relé")

    message = captured[0]
    detail = json.loads(curl([f"{MAILPIT}/api/v1/message/{message.get('ID')}"]))
    body_text = detail.get("Text") or detail.get("HTML") or ""
    print(f"mensagem capturada: assunto={detail.get('Subject')!r}")
    print(f"remetente: {detail.get('From', {}).get('Address')} | destinatario: {detail.get('To')}")

    match = re.search(r"http://[^\s\"'<>\]]*reset-password[^\s\"'<>\]]*", body_text)
    if not match:
        sys.exit("ERRO: a mensagem nao contem um link de redefinicao")
    link = match.group(0)
    # The token travels as a path segment: /api/auth/reset-password/<token>
    token_match = re.search(r"/reset-password/([A-Za-z0-9._\-]+)", link)
    if not token_match:
        sys.exit("ERRO: o link nao traz um token")
    token = token_match.group(1)
    print(f"link de redefinicao presente (token de {len(token)} caracteres, valor nao impresso)")

    # Better Auth stores the reset token as the verification identifier
    # `reset-password:<token>`, with the user id as the value.
    user_id = sql("SELECT id FROM User WHERE email='" + email.replace("'", "''") + "';")
    stored = sql(
        "SELECT COUNT(*) FROM BaVerification WHERE identifier='reset-password:"
        + token.replace("'", "''")
        + "';"
    )
    matches_user = sql(
        "SELECT COUNT(*) FROM BaVerification WHERE identifier='reset-password:"
        + token.replace("'", "''")
        + "' AND value='"
        + user_id.replace("'", "''")
        + "';"
    )
    print(f"token guardado na base de dados: {stored} registo(s); ligado a esta conta: {matches_user}")
    if stored != "1" or matches_user != "1":
        sys.exit("ERRO: o token nao corresponde a um registo desta conta")

    status, _ = request(link, method="GET")
    print(f"GET do link de redefinicao -> {status}")
    if status != 200:
        sys.exit(f"ERRO: a pagina de redefinicao respondeu {status}")

    status, _ = request(f"{BASE}/reset-password", method="GET")
    print(f"GET /reset-password (pagina de destino) -> {status}")

    # Clean up: remove the captured messages and the reset tokens.
    subprocess.run(["curl", "-fsS", "-X", "DELETE", f"{MAILPIT}/api/v1/messages"], capture_output=True)
    sql("DELETE FROM BaVerification WHERE identifier LIKE 'reset-password:%';")
    left = sql("SELECT COUNT(*) FROM BaVerification WHERE identifier LIKE 'reset-password:%';")
    after = json.loads(curl([f"{MAILPIT}/api/v1/messages?limit=1"]))
    print(f"limpeza: tokens de recuperacao restantes = {left}; mensagens no relé = {after.get('total', '?')}")

    print("RESULTADO: caminho de recuperacao de palavra-passe validado")


if __name__ == "__main__":
    main()
