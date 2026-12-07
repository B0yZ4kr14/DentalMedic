#!/usr/bin/env python3
"""Auditoria de isolamento multi-tenant: encontra as consultas que não filtram
pela clínica.

Lê `prisma/schema.prisma` para saber que modelos carregam `hospitalId` e
varre `app/` e `lib/` à procura de chamadas Prisma a esses modelos. Uma
chamada é filtrada quando o filtro da clínica aparece na própria chamada ou
numa variável de filtro declarada no ficheiro.

O instrumento ASSINALA, não decide: o filtro pode estar no código à volta
(um registo lido e a clínica comparada em código, como o AGENTS.md permite).
Por isso a saída tem de ser lida por uma pessoa.

    python3 tenant-audit.py [raiz-do-repositório] [--report ficheiro.json]

O código de saída é 0 mesmo com assinalados: um assinalado que uma pessoa
analisou e aceitou é informação, não falha. O que não pode é uma escrita por
id que ninguém chegou a ver.
"""

import argparse
import json
import pathlib
import re
import sys

READS = {'findMany', 'findFirst', 'findUnique', 'count', 'aggregate', 'groupBy'}
WRITES = {'create', 'createMany', 'update', 'updateMany', 'upsert', 'delete', 'deleteMany'}


def balanced(text, start):
    """O texto dos parênteses que abrem em `start`."""
    depth = 0
    i = start
    in_str = None
    while i < len(text):
        c = text[i]
        if in_str:
            if c == '\\':
                i += 2
                continue
            if c == in_str:
                in_str = None
        elif c in '\'"`':
            in_str = c
        elif c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
        elif c == ')' and depth == 0:
            return text[start:i]
        i += 1
    return text[start:]


def line_of(text, index):
    return text.count('\n', 0, index) + 1


def tenant_models(schema_path):
    src = schema_path.read_text()
    models = re.findall(r'^model (\w+) \{(.*?)^\}', src, re.S | re.M)
    # No Prisma o acesso é pelo nome em camelCase; o esquema escreve em PascalCase.
    return {
        n[0].lower() + n[1:] for n, b in models if re.search(r'^\s*hospitalId\s+String', b, re.M)
    }


def filter_vars(text):
    """Variáveis de filtro declaradas no ficheiro, com o seu texto."""
    out = {}
    for m in re.finditer(r'(?:const|let|var)\s+(\w+)\s*(?::[^=]+)?=\s*\{', text):
        out[m.group(1)] = balanced(text, m.end() - 1)
    return out


def is_scoped(args, vars_):
    """O filtro da clínica está na chamada ou na variável que ela usa."""
    if re.search(r'hospitalId', args):
        return True
    candidates = set(re.findall(r'where:\s*(\w+)', args))
    if re.search(r'(?<![:\w])where(?=\s*[,}])', args):
        candidates.add('where')
    for var in candidates:
        body = vars_.get(var)
        if body and re.search(r'hospitalId', body):
            return True
    return False


def audit(root):
    tenant = tenant_models(root / 'prisma' / 'schema.prisma')
    reads, writes = [], []

    files = [
        p
        for base in ('app', 'lib')
        for p in sorted((root / base).rglob('*.ts'))
        if 'lib/generated' not in str(p)
    ]

    for path in files:
        text = path.read_text()
        rel = str(path.relative_to(root))
        vars_ = filter_vars(text)
        calls = [
            (m.start(), m.group(1), m.group(2), balanced(text, m.end() - 1))
            for m in re.finditer(r'prisma\.(\w+)\.(\w+)\s*\(', text)
        ]

        for index, (pos, model, op, args) in enumerate(calls):
            if model not in tenant:
                continue
            if is_scoped(args, vars_):
                continue

            entry = {
                'file': rel,
                'line': line_of(text, pos),
                'call': f'{model}.{op}',
                'snippet': ' '.join(args[:180].split()),
            }

            if op in WRITES:
                # Uma escrita por id só é segura se antes dela houver uma
                # leitura do mesmo modelo já filtrada pela clínica.
                scoped_read = None
                for _, other_model, other_op, other_args in calls[:index]:
                    if other_model != model or other_op.startswith('create'):
                        continue
                    if not is_scoped(other_args, vars_):
                        continue
                    scoped_read = f'{other_model}.{other_op}'
                    break
                entry['scoped_read_before'] = scoped_read
                writes.append(entry)
            elif op in READS:
                reads.append(entry)

    return {'tenant_models': len(tenant), 'reads': reads, 'writes': writes}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', nargs='?', default='.', help='a raiz do repositório')
    parser.add_argument('--report', help='onde gravar o relatório em JSON')
    args = parser.parse_args()

    root = pathlib.Path(args.root).resolve()
    result = audit(root)

    print(f'modelos com hospitalId: {result["tenant_models"]}')
    print(f'leituras sem filtro de clínica: {len(result["reads"])}')
    for r in result['reads']:
        print(f'  {r["file"]}:{r["line"]}  {r["call"]}')
        print(f'      {r["snippet"]}')

    print(f'\nescritas sem filtro de clínica: {len(result["writes"])}')
    for w in result['writes']:
        mark = '' if w['scoped_read_before'] else '  ← sem leitura filtrada antes'
        print(f'  {w["file"]}:{w["line"]}  {w["call"]}{mark}')

    if args.report:
        pathlib.Path(args.report).write_text(
            json.dumps(result, indent=2, ensure_ascii=False) + '\n'
        )
        print(f'\nrelatório escrito: {args.report}')

    return 0


if __name__ == '__main__':
    sys.exit(main())
