#!/usr/bin/env python3
"""Fills a clinic with example data — the whole catalogue and every module.

The seed that ships with the app creates a thin slice: one clinic, one
patient, a couple of procedures. This script fills the rest, so the screens
have something real behind them — treatments, prescriptions, appointments,
invoices, payments, stock, laboratory orders, memberships, surveys, staff
attendance, instruments, devices — and so the settings of the clinic are
complete rather than half-written.

Everything is created through the public API, so the validation of the API is
exercised too: a payload the API refuses is a defect to fix, not something to
work around here.

The API has rules this script follows rather than fights:

  - an appointment cannot be created in the past, so the appointments of the
    history are created for today and then moved with PUT /api/appointments/[id];
  - a record is created in its initial state (the treatment PLANNED, the
    purchase order DRAFT, the laboratory order CREATED) and moved forward by
    the route that owns the transition;
  - the shifts and the communication preferences are replaced with PUT.

How it authenticates
--------------------
Either with the credentials of an administrator of the clinic:

    python3 demo-dataset.py --base http://127.0.0.1:3100 \
        --email admin@example.com --password '...'

or with a temporary administrator it creates itself and removes at the end
(the file carries a password and the bcrypt hash of it, so the script never
has to hash anything and never prints the password):

    python3 demo-dataset.py --base http://127.0.0.1:3100 \
        --credential /tmp/demo-admin.json --hospital <hospitalId>

Nothing is created twice: the script looks for its own marker (a procedure
with the code DEMO-CATALOG-0001) and refuses to run twice unless --force is
given.

    python3 demo-dataset.py --help
"""

import argparse
import datetime
import hashlib
import http.cookiejar
import json
import os
import random
import subprocess
import sys
import time
import urllib.error
import urllib.request

# --------------------------------------------------------------------------
# The catalogue of example data
# --------------------------------------------------------------------------

PROCEDURES = [
    # (code, name, category, minutes, price)
    ("DEMO-CATALOG-0001", "Consulta de avaliação", "DIAGNOSTIC", 30, 180),
    ("DEMO-CATALOG-0002", "Radiografia panorâmica", "DIAGNOSTIC", 20, 450),
    ("DEMO-CATALOG-0003", "Radiografia periapical", "DIAGNOSTIC", 15, 220),
    ("DEMO-CATALOG-0004", "Profilaxia — limpeza dentária", "PREVENTIVE", 40, 320),
    ("DEMO-CATALOG-0005", "Aplicação de flúor", "PREVENTIVE", 20, 180),
    ("DEMO-CATALOG-0006", "Selante de fissuras", "PREVENTIVE", 30, 260),
    ("DEMO-CATALOG-0007", "Restauração em resina composta", "RESTORATIVE", 50, 480),
    ("DEMO-CATALOG-0008", "Restauração em amalgama", "RESTORATIVE", 45, 390),
    ("DEMO-CATALOG-0009", "Restauração de cárie em resina", "RESTORATIVE", 45, 420),
    ("DEMO-CATALOG-0010", "Coroa de porcelana", "PROSTHODONTIC", 90, 2400),
    ("DEMO-CATALOG-0011", "Coroa metal-cerâmica", "PROSTHODONTIC", 90, 1900),
    ("DEMO-CATALOG-0012", "Prótese parcial removível", "PROSTHODONTIC", 60, 1650),
    ("DEMO-CATALOG-0013", "Prótese total", "PROSTHODONTIC", 60, 2800),
    ("DEMO-CATALOG-0014", "Endodontia — tratamento de canal", "ENDODONTIC", 90, 1200),
    ("DEMO-CATALOG-0015", "Retratamento de canal", "ENDODONTIC", 90, 1500),
    ("DEMO-CATALOG-0016", "Apexificação", "ENDODONTIC", 60, 980),
    ("DEMO-CATALOG-0017", "Curetagem periodontal", "PERIODONTIC", 60, 720),
    ("DEMO-CATALOG-0018", "Escalonamento e polimento", "PERIODONTIC", 45, 480),
    ("DEMO-CATALOG-0019", "Cirurgia periodontal", "PERIODONTIC", 90, 2100),
    ("DEMO-CATALOG-0020", "Extração simples", "ORAL_SURGERY", 30, 350),
    ("DEMO-CATALOG-0021", "Extração de terceiro molar", "ORAL_SURGERY", 60, 780),
    ("DEMO-CATALOG-0022", "Extração cirúrgica", "ORAL_SURGERY", 75, 1100),
    ("DEMO-CATALOG-0023", "Bioppsia de tecido mole", "ORAL_SURGERY", 45, 950),
    ("DEMO-CATALOG-0024", "Aparelho ortodôntico metálico", "ORTHODONTIC", 120, 4500),
    ("DEMO-CATALOG-0025", "Aparelho ortodôntico cerâmico", "ORTHODONTIC", 120, 5200),
    ("DEMO-CATALOG-0026", "Alinhador — primeira série", "ORTHODONTIC", 60, 3800),
    ("DEMO-CATALOG-0027", "Clareamento dentário", "COSMETIC", 60, 890),
    ("DEMO-CATALOG-0028", "Faceta de porcelana", "COSMETIC", 90, 2600),
    ("DEMO-CATALOG-0029", "Contorno de sorriso", "COSMETIC", 60, 1400),
    ("DEMO-CATALOG-0030", "Implante dentário", "ORAL_SURGERY", 120, 3800),
    ("DEMO-CATALOG-0031", "Atendimento de urgência", "EMERGENCY", 30, 400),
    ("DEMO-CATALOG-0032", "Controlo de pós-operatório", "DIAGNOSTIC", 20, 150),
    ("DEMO-CATALOG-0033", "Sondagem periodontal", "DIAGNOSTIC", 30, 260),
    ("DEMO-CATALOG-0034", "Planeamento digital do sorriso", "COSMETIC", 45, 600),
    ("DEMO-CATALOG-0035", "Placa de mordida", "PREVENTIVE", 30, 350),
    ("DEMO-CATALOG-0036", "Remoção de tártaro", "PERIODONTIC", 40, 300),
]

PROCEDURE_NAMES = {f"proc:{code}": name for code, name, *_ in PROCEDURES}

MEDICATIONS = [
    # (name, generic, category, form, strength)
    ("Amoxicilina", "Amoxicilina", "Antibiótico", "Cápsula", "500 mg"),
    ("Clindamicina", "Clindamicina", "Antibiótico", "Cápsula", "300 mg"),
    ("Amoxicilina e ácido clavulânico", "Amoxicilina/Clavulato", "Antibiótico", "Comprimido", "875/125 mg"),
    ("Metronidazol", "Metronidazol", "Antibiótico", "Comprimido", "400 mg"),
    ("Azitromicina", "Azitromicina", "Antibiótico", "Comprimido", "500 mg"),
    ("Ibuprofeno", "Ibuprofeno", "Anti-inflamatório", "Comprimido", "400 mg"),
    ("Dipirona", "Dipirona", "Analgésico", "Comprimido", "500 mg"),
    ("Paracetamol", "Paracetamol", "Analgésico", "Comprimido", "750 mg"),
    ("Nimesulida", "Nimesulida", "Anti-inflamatório", "Comprimido", "100 mg"),
    ("Dexametasona", "Dexametasona", "Corticoide", "Comprimido", "4 mg"),
    ("Clorexidina 0,12%", "Clorexidina", "Antisséptico", "Colutório", "0,12%"),
    ("Iodopovidona", "Povidona iodada", "Antisséptico", "Solução", "10%"),
    ("Fluoreto de sódio", "Fluoreto de sódio", "Profilático", "Gel", "1,1%"),
    ("Hidroxicloroquina", "Hidroxicloroquina", "Imunossupressor", "Comprimido", "200 mg"),
    ("Vitamina D", "Colecalciferol", "Suplemento", "Cápsula", "2000 UI"),
    ("Vitamina C", "Ácido ascórbico", "Suplemento", "Comprimido", "500 mg"),
    ("Ômega 3", "EPA/DHA", "Suplemento", "Cápsula", "1000 mg"),
    ("Protetor gengival", "Butil metacrilato", "Material", "Gel", "—"),
    ("Cimento de hidróxido de cálcio", "Hidróxido de cálcio", "Material", "Pasta", "—"),
    ("Anestésico local — lidocaína", "Lidocaína", "Anestésico", "Cápsula", "2%"),
]

STAFF = [
    # (first, last, role, specialisation, employeeId, email, phone)
    ("Dra. Eliane", "Alice", "ADMIN", "Direcção clínica", "EMP100", "eliane.alice@esmithodontologia.com.br", "11988114318"),
    ("Dr. Ricardo", "Moraes", "DOCTOR", "Clínica geral", "EMP101", "ricardo.moraes@esmithodontologia.com.br", "11988114319"),
    ("Dra. Helena", "Vasconcelos", "DOCTOR", "Endodontia", "EMP102", "helena.vasconcelos@esmithodontologia.com.br", "11988114320"),
    ("Dr. Paulo", "Siqueira", "DOCTOR", "Ortodontia", "EMP103", "paulo.siqueira@esmithodontologia.com.br", "11988114321"),
    ("Dra. Camila", "Rocha", "DOCTOR", "Periodontia", "EMP104", "camila.rocha@esmithodontologia.com.br", "11988114322"),
    ("Dr. Renato", "Lopes", "DOCTOR", "Cirurgia bucomaxilar", "EMP105", "renato.lopes@esmithodontologia.com.br", "11988114323"),
    ("Marina", "Alves", "RECEPTIONIST", "Atendimento", "EMP106", "marina.alves@esmithodontologia.com.br", "11988114324"),
    ("Bruno", "Cardoso", "ACCOUNTANT", "Faturamento", "EMP107", "bruno.cardoso@esmithodontologia.com.br", "11988114325"),
    ("Sofia", "Nunes", "RECEPTIONIST", "Higienista", "EMP108", "sofia.nunes@esmithodontologia.com.br", "11988114326"),
    ("Tiago", "Barbosa", "LAB_TECH", "Laboratório", "EMP109", "tiago.barbosa@esmithodontologia.com.br", "11988114327"),
]

PATIENTS = [
    # (first, last, gender, birth, phone, email, city, state, pincode, occupation, blood, conditions)
    ("Ana Paula", "Ribeiro", "FEMALE", "1988-03-12", "11981120001", "ana.ribeiro@example.com.br", "São Paulo", "SP", "01310-100", "Advogada", "A_POSITIVE", []),
    ("Carlos Eduardo", "Moura", "MALE", "1979-11-05", "11981120002", "carlos.moura@example.com.br", "São Paulo", "SP", "01425-001", "Engenheiro", "O_POSITIVE", ["hasHypertension"]),
    ("Juliana", "Ferreira", "FEMALE", "1995-07-21", "11981120003", "juliana.ferreira@example.com.br", "Campinas", "SP", "13010-300", "Designer", "B_POSITIVE", []),
    ("Marcos Antonio", "Pereira", "MALE", "1965-01-30", "11981120004", "marcospereira@example.com.br", "São Paulo", "SP", "02010-000", "Aposentado", "A_NEGATIVE", ["hasDiabetes", "hasHypertension", "hasHeartDisease"]),
    ("Beatriz", "Almeida", "FEMALE", "2001-05-18", "11981120005", "beatriz.almeida@example.com.br", "São Paulo", "SP", "05422-000", "Estudante", "O_NEGATIVE", []),
    ("Rafael", "Teixeira", "MALE", "1990-09-09", "11981120006", "rafael.teixeira@example.com.br", "São Paulo", "SP", "04101-000", "Programador", "AB_POSITIVE", []),
    ("Patrícia", "Gonçalves", "FEMALE", "1983-12-02", "11981120007", "patricia.goncalves@example.com.br", "Guarulhos", "SP", "07012-000", "Enfermeira", "A_POSITIVE", ["hasAllergies"]),
    ("Fernando", "Ribeiro", "MALE", "1972-04-14", "11981120008", "fernando.ribeiro@example.com.br", "São Paulo", "SP", "01311-000", "Comerciante", "O_POSITIVE", ["hasAsthma"]),
    ("Luciana", "Carvalho", "FEMALE", "1998-08-23", "11981120009", "luciana.carvalho@example.com.br", "São Paulo", "SP", "05580-000", "Fotógrafa", "B_NEGATIVE", []),
    ("Rodrigo", "Barbosa", "MALE", "1986-02-27", "11981120010", "rodrigo.barbosa@example.com.br", "Osasco", "SP", "06040-000", "Professor", "A_POSITIVE", []),
    ("Vanessa", "Moreira", "FEMALE", "1993-06-11", "11981120011", "vanessa.moreira@example.com.br", "São Paulo", "SP", "01310-200", "Advogada", "AB_NEGATIVE", []),
    ("Gustavo", "Lima", "MALE", "1968-10-08", "11981120012", "gustavo.lima@example.com.br", "São Paulo", "SP", "02516-000", "Motorista", "A_NEGATIVE", ["hasDiabetes"]),
    ("Tatiane", "Freitas", "FEMALE", "1996-03-03", "11981120013", "tatiane.freitas@example.com.br", "São Paulo", "SP", "04705-000", "Cabeleireira", "O_NEGATIVE", []),
    ("Sérgio", "Rocha", "MALE", "1959-07-19", "11981120014", "sergio.rocha@example.com.br", "São Paulo", "SP", "02010-000", "Aposentado", "B_POSITIVE", ["hasHeartDisease", "hasBleedingDisorder"]),
    ("Isabela", "Monteiro", "FEMALE", "2004-11-25", "11981120015", "isabela.monteiro@example.com.br", "São Paulo", "SP", "04101-000", "Estudante", "A_POSITIVE", []),
    ("Eduardo", "Pinheiro", "MALE", "1994-01-06", "11981120016", "eduardo.pinheiro@example.com.br", "São Paulo", "SP", "01310-100", "Cozinheiro", "O_POSITIVE", []),
    ("Renata", "Duarte", "FEMALE", "1987-09-16", "11981120017", "renata.duarte@example.com.br", "Santo André", "SP", "09010-000", "Secretária", "AB_POSITIVE", ["hasAllergies"]),
    ("André", "Cardoso", "MALE", "1981-05-22", "11981120018", "andre.cardoso@example.com.br", "São Paulo", "SP", "01500-000", "Analista", "B_NEGATIVE", []),
    ("Aline", "Castro", "FEMALE", "1992-12-30", "11981120019", "aline.castro@example.com.br", "São Paulo", "SP", "04551-000", "Jornalista", "O_POSITIVE", []),
    ("Cláudio", "Moreira", "MALE", "1975-08-13", "11981120020", "claudio.moreira@example.com.br", "São Paulo", "SP", "05422-000", "Comerciante", "A_POSITIVE", ["hasHypertension"]),
    ("Débora", "Azevedo", "FEMALE", "1990-03-28", "11981120021", "debora.azevedo@example.com.br", "São Paulo", "SP", "01310-200", "Tradutora", "AB_NEGATIVE", []),
    ("Fábio", "Nogueira", "MALE", "1978-06-15", "11981120022", "fabio.nogueira@example.com.br", "Barueri", "SP", "06440-000", "Gerente", "O_NEGATIVE", []),
    ("Mariana", "Cordeiro", "FEMALE", "1999-10-07", "11981120023", "mariana.cordeiro@example.com.br", "São Paulo", "SP", "02113-000", "Estagiária", "A_POSITIVE", []),
    ("Otávio", "Machado", "MALE", "1962-04-05", "11981120024", "otavio.machado@example.com.br", "São Paulo", "SP", "02010-000", "Aposentado", "B_NEGATIVE", ["hasDiabetes"]),
    ("Priscila", "Rezende", "FEMALE", "1984-02-19", "11981120025", "priscila.rezende@example.com.br", "São Paulo", "SP", "04101-000", "Veterinária", "O_POSITIVE", []),
    ("Alexandre", "Bittencourt", "MALE", "1991-11-27", "11981120026", "alexandre.bittencourt@example.com.br", "São Paulo", "SP", "05422-000", "Advogado", "A_NEGATIVE", []),
    ("Sabrina", "Fonseca", "FEMALE", "1997-07-03", "11981120027", "sabrina.fonseca@example.com.br", "São Paulo", "SP", "01310-100", "Designer", "AB_POSITIVE", []),
    ("Leandro", "Duarte", "MALE", "1989-05-21", "11981120028", "leandro.duarte@example.com.br", "São Paulo", "SP", "05580-000", "Cozinheiro", "B_POSITIVE", []),
    ("Helena", "Pires", "FEMALE", "2002-01-09", "11981120029", "helena.pires@example.com.br", "São Paulo", "SP", "01500-000", "Estudante", "O_NEGATIVE", []),
    ("Vitor", "Albuquerque", "MALE", "1967-09-17", "11981120030", "vitor.albuquerque@example.com.br", "São Paulo", "SP", "04551-000", "Contador", "A_POSITIVE", ["hasHypertension", "hasDiabetes"]),
]

INVENTORY_CATEGORIES = [
    ("Materiais de restauração", "Resinas, compósitos, cimentos e amalgamas"),
    ("Materiais de endodontia", "Limas, cones e irrigantes"),
    ("Materiais protéticos", "Pórons, cerâmicas e materiais de ajuste"),
    ("Equipamentos", "Compressores, autoclaves e motores"),
    ("Descartáveis", "Máscaras, luvas, gazes e seringas"),
    ("Medicamentos", "Anestésicos, antissépticos e medicamentos"),
    ("Material de escritório", "Papel, toners e material de impressão"),
    ("Biossegurança", "Barreiras, filtros e esterilização"),
    ("Ortodontia", "Brackets, fios e elásticos"),
    ("Cirurgia", "Fios de sutura, brocas e instrumentos cirúrgicos"),
]

INVENTORY_ITEMS = [
    # (sku, name, category index, unit, type, stock, min, reorder, cost, price)
    ("DEMO-MAT-001", "Resina composta A2", 0, "unidade", "DENTAL_MATERIAL", 40, 10, 20, 180, 320),
    ("DEMO-MAT-002", "Resina composta A3", 0, "unidade", "DENTAL_MATERIAL", 35, 10, 20, 180, 320),
    ("DEMO-MAT-003", "Cimento de fosfato de zinco", 0, "frasco", "DENTAL_MATERIAL", 12, 4, 8, 95, 160),
    ("DEMO-MAT-004", "Amálgama em cápsula", 0, "caixa", "DENTAL_MATERIAL", 8, 3, 6, 420, 680),
    ("DEMO-END-001", "Lima K 21", 1, "unidade", "INSTRUMENT", 25, 10, 20, 22, 45),
    ("DEMO-END-002", "Lima K 25", 1, "unidade", "INSTRUMENT", 20, 10, 20, 22, 45),
    ("DEMO-END-003", "Cones de gutta-percha", 1, "caixa", "DENTAL_MATERIAL", 14, 5, 10, 110, 190),
    ("DEMO-END-004", "Hipoclorito de sódio 5,25%", 1, "frasco", "MEDICINE", 9, 4, 8, 28, 55),
    ("DEMO-PRO-001", "Pó de porcelana", 2, "caixa", "DENTAL_MATERIAL", 6, 2, 4, 780, 1250),
    ("DEMO-PRO-002", "Cerâmica vítrea", 2, "caixa", "DENTAL_MATERIAL", 5, 2, 4, 640, 1080),
    ("DEMO-PRO-003", "Disco de zircônia", 2, "unidade", "DENTAL_MATERIAL", 4, 2, 3, 920, 1500),
    ("DEMO-PRO-004", "Resina para prótese", 2, "frasco", "DENTAL_MATERIAL", 7, 3, 5, 210, 360),
    ("DEMO-EQP-001", "Compressor de ar", 3, "unidade", "EQUIPMENT", 2, 1, 1, 3200, 4600),
    ("DEMO-EQP-002", "Autoclave 12 litros", 3, "unidade", "EQUIPMENT", 1, 1, 1, 5400, 7900),
    ("DEMO-EQP-003", "Motor de endodontia", 3, "unidade", "EQUIPMENT", 3, 1, 2, 1900, 2900),
    ("DEMO-EQP-004", "Seringa de alta pressão", 3, "unidade", "EQUIPMENT", 5, 2, 3, 340, 620),
    ("DEMO-DES-001", "Máscara cirúrgica", 4, "caixa", "CONSUMABLE", 60, 20, 40, 28, 60),
    ("DEMO-DES-002", "Luvas de nitrilo M", 4, "caixa", "CONSUMABLE", 45, 15, 30, 62, 110),
    ("DEMO-DES-003", "Gaze esteril 10x10", 4, "pacote", "CONSUMABLE", 80, 20, 40, 18, 40),
    ("DEMO-DES-004", "Seringa descartável 5 ml", 4, "unidade", "CONSUMABLE", 120, 40, 80, 3, 9),
    ("DEMO-MED-001", "Lidocaína 2% (cartucho)", 5, "unidade", "MEDICINE", 50, 15, 30, 12, 25),
    ("DEMO-MED-002", "Clorexidina 0,12% (1 L)", 5, "frasco", "MEDICINE", 10, 3, 6, 38, 70),
    ("DEMO-MED-003", "Iodopovidona 10% (1 L)", 5, "frasco", "MEDICINE", 7, 3, 6, 45, 82),
    ("DEMO-MED-004", "Iodopovidona gel", 5, "unidade", "MEDICINE", 12, 4, 8, 28, 55),
    ("DEMO-EXE-001", "Bobina de papel", 6, "unidade", "OFFICE_SUPPLY", 30, 10, 20, 32, 60),
    ("DEMO-EXE-002", "Toner de impressora", 6, "unidade", "OFFICE_SUPPLY", 4, 2, 3, 420, 690),
    ("DEMO-EXE-003", "Material de impressão alginate", 6, "unidade", "DENTAL_MATERIAL", 14, 5, 10, 95, 165),
    ("DEMO-EXE-004", "Molde de silicone", 6, "unidade", "DENTAL_MATERIAL", 6, 2, 4, 130, 220),
    ("DEMO-BIO-001", "Barreira de mucosa", 7, "unidade", "CONSUMABLE", 90, 30, 50, 14, 30),
    ("DEMO-BIO-002", "Fita esterilizadora", 7, "rolo", "CONSUMABLE", 18, 6, 12, 22, 45),
    ("DEMO-BIO-003", "Bolsa de esterilização", 7, "unidade", "CONSUMABLE", 55, 20, 40, 9, 22),
    ("DEMO-BIO-004", "Indicador químico", 7, "caixa", "CONSUMABLE", 11, 4, 8, 75, 130),
    ("DEMO-ORT-001", "Bracket metálico", 8, "unidade", "DENTAL_MATERIAL", 240, 80, 160, 4, 9),
    ("DEMO-ORT-002", "Fio de ortodontia 0,016", 8, "unidade", "DENTAL_MATERIAL", 40, 15, 30, 28, 55),
    ("DEMO-ORT-003", "Elástico ortodôntico", 8, "pacote", "DENTAL_MATERIAL", 22, 8, 15, 35, 70),
    ("DEMO-CIR-001", "Fio de sutura 3-0", 9, "unidade", "CONSUMABLE", 48, 15, 30, 18, 38),
    ("DEMO-CIR-002", "Broca esférica 1/4", 9, "unidade", "INSTRUMENT", 36, 12, 24, 25, 52),
    ("DEMO-CIR-003", "Cimento cirúrgico", 9, "frasco", "DENTAL_MATERIAL", 9, 3, 6, 260, 420),
]

SUPPLIERS = [
    ("DEMO-FOR-001", "Dental Distribuidora Brasil", "1132451000", "vendas@dentaldistribuidora.example.com.br", "ACTIVE"),
    ("DEMO-FOR-002", "Protdental Supplies", "1144562000", "comercial@protdental.example.com.br", "ACTIVE"),
    ("DEMO-FOR-003", "Odonto Suprimentos", "1155673000", "pedidos@odontosuprimentos.example.com.br", "ACTIVE"),
    ("DEMO-FOR-004", "BioDental Antibodies", "1166784000", "contato@biodental.example.com.br", "ACTIVE"),
    ("DEMO-FOR-005", "Lab-Material Comércio", "1177895000", "vendas@labmaterial.example.com.br", "ACTIVE"),
    ("DEMO-FOR-006", "Dental Imports", "1188906000", "imports@dentalimports.example.com.br", "INACTIVE"),
]

LAB_VENDORS = [
    ("Laboratório São Paulo", "1132001000", "lab@laboratoriosaopaulo.example.com.br", "Coroa, Ponte, Prótese", "ACTIVE"),
    ("Protética Central", "1142002000", "contato@proteticacentral.example.com.br", "Coroa, Faceta, Inlay", "ACTIVE"),
    ("Laboratório Smile", "1152003000", "contato@laboratoriosmile.example.com.br", "Alinhador, Retentor", "ACTIVE"),
    ("Prótese Oral Premium", "1162004000", "atendimento@proteseoralpremium.example.com.br", "Prótese total, Parcial", "ACTIVE"),
    ("Laboratório Íntegra", "1172005000", "contato@laboratoriointegra.example.com.br", "Implante, Modelo", "ACTIVE"),
    ("Dental Lab Archive", "1182006000", "arquivo@dentallabarchive.example.com.br", "Outros", "INACTIVE"),
]

INSURERS = [
    ("DEMO-SEG-001", "SulAmérica", "SULAMERICA"),
    ("DEMO-SEG-002", "Bradesco Saúde", "BRADESCO"),
    ("DEMO-SEG-003", "Amil", "AMIL"),
    ("DEMO-SEG-004", "Unimed", "UNIMED"),
    ("DEMO-SEG-005", "Porto Seguro Saúde", "PORTOSEGURO"),
    ("DEMO-SEG-006", "Hapvida", "HAPVIDA"),
]

MEMBERSHIP_PLANS = [
    ("Plano Essencial", "Prevenção e consultas de rotina", 120, 12, ["Profilaxia anual", "Consulta de avaliação", "Radiografia panorâmica anual"], 10),
    ("Plano Intermédio", "Prevenção e restaurações simples", 220, 12, ["Duas profilaxias", "Quatro restaurações", "Radiografia panorâmica anual"], 15),
    ("Plano Premium", "Cobertura completa de manutenção", 380, 12, ["Profilaxia trimestral", "Restaurações e canal sem custo", "Clareamento anual", "Emergência 24 h"], 20),
    ("Plano Familiar", "Plano por família, até quatro pessoas", 480, 12, ["O que o plano Essencial inclui", "Escalonamento familiar", "Atendimento prioritário"], 25),
]

SURVEYS = [
    ("Satisfação com o atendimento", "SATISFACTION", "POST_APPOINTMENT", [
        ("Como foi o atendimento da equipa?", "rating", True),
        ("O tempo de espera foi aceitável?", "rating", True),
        ("O que poderíamos melhorar?", "text", False),
    ]),
    ("Net Promoter Score", "NPS", "POST_TREATMENT", [
        ("De 0 a 10, quanto recomendaria a nossa clínica?", "multiple_choice", True),
        ("Qual o motivo da sua nota?", "text", False),
    ]),
    ("Qualidade do tratamento", "SERVICE_QUALITY", "MANUAL", [
        ("O resultado ficou como esperava?", "rating", True),
        ("Houve algum desconforto durante o procedimento?", "yes_no", True),
    ]),
]

COMMUNICATION_TEMPLATES = [
    ("Lembrete de consulta — 24 h", "APPOINTMENT", "SMS", "Olá {name}, amanhã ({date}) às {time} tem consulta em {clinic}. Confirme a sua presença pelo portal ou pelo telefone {phone}."),
    ("Lembrete de consulta — 2 h", "APPOINTMENT", "SMS", "Olá {name}, a sua consulta é hoje às {time} em {clinic}. Estamos à espera de si."),
    ("Confirmação de consulta", "APPOINTMENT", "EMAIL", "<p>Olá {name}, a sua consulta está confirmada para <strong>{date} às {time}</strong>.</p><p>Clínica: {clinic}, {address}.</p>"),
    ("Fatura emitida", "PAYMENT", "EMAIL", "<p>Olá {name}, a fatura {invoice} no valor de {amount} foi emitida. Pode pagar pelo portal ou por PIX/UPI: {upi}.</p>"),
    ("Lembrete de fatura em aberto", "PAYMENT", "SMS", "Olá {name}, a fatura {invoice} no valor de {amount} continua em aberto. Regularize em {clinic} ou pelo portal."),
    ("Parabéns pelo aniversário", "BIRTHDAY", "SMS", "Feliz aniversário, {name}! A {clinic} deseja-lhe um dia ensolarado. Passe por aqui para uma profilaxia."),
    ("Campanha de sorrisos", "PROMOTIONAL", "SMS", "{name}, aproveite a nossa avaliação de saúde oral sem custo. Agende pelo portal."),
    ("Seguimento pós-operatório", "FOLLOW_UP", "SMS", "Olá {name}, como foi a sua recuperação? Se tiver dor ou inchaço, fale connosco: {phone}."),
    ("Trabalho de laboratório pronto", "LAB_WORK", "SMS", "Olá {name}, o seu trabalho de laboratório está pronto. Pode passar na {clinic} a partir das {time}."),
    ("Instruções pós-extracção", "PRESCRIPTION", "EMAIL", "Olá {name}, seguem as instruções após a extracção: refeições frias, higiene delicada e a medicação indicada."),
    ("Aviso de estoque", "GENERAL", "IN_APP", "{name}, o item {item} atingiu o estoque mínimo ({stock})."),
    ("Confirmação de pagamento", "PAYMENT", "EMAIL", "<p>Olá {name}, recebemos o seu pagamento de {amount}. A fatura {invoice} está quitada.</p>"),
]

MARKETING_AUTOMATIONS = [
    ("Consulta sem voltar", {"type": "NO_VISIT", "days": 90}, {"type": "CREATE_NOTIFICATION", "params": {}}),
    ("Aniversário a caminho", {"type": "BIRTHDAY_UPCOMING", "days": 3}, {"type": "SEND_SMS", "params": {}}),
    ("Plano de tratamento pendente", {"type": "TREATMENT_PLAN_PENDING", "days": 7}, {"type": "SEND_EMAIL", "params": {}}),
    ("Plano a expirar", {"type": "MEMBERSHIP_EXPIRING", "days": 15}, {"type": "SEND_EMAIL", "params": {}}),
    ("Depois da consulta", {"type": "POST_APPOINTMENT", "days": 1}, {"type": "SEND_SMS", "params": {}}),
    ("Fatura em atraso", {"type": "PAYMENT_OVERDUE", "days": 7}, {"type": "SEND_EMAIL", "params": {}}),
]

FORMS = [
    (
        "Histórico médico — ficha completa",
        "Formulário de anamnese com todas as condições sistémicas",
        "MEDICAL_HISTORY",
        [
            {"id": "f1", "label": "Alergias a medicamentos", "type": "text", "required": False},
            {"id": "f2", "label": "Doenças cardiopáticas", "type": "text", "required": False},
            {"id": "f3", "label": "Uso de anticoagulantes", "type": "checkbox", "required": True},
            {"id": "f4", "label": "Gravidez", "type": "checkbox", "required": False},
            {"id": "f5", "label": "Observações", "type": "textarea", "required": False},
        ],
    ),
    (
        "Consentimento de tratamento",
        "Consentimento informado para procedimentos odontochirúrgicos",
        "CONSENT",
        [
            {"id": "f1", "label": "Li e compreendi as informações", "type": "checkbox", "required": True},
            {"id": "f2", "label": "Assinatura do responsável", "type": "text", "required": True},
            {"id": "f3", "label": "Data", "type": "date", "required": True},
        ],
    ),
    (
        "Ficha de admissão",
        "Questionário de entrada do paciente",
        "INTAKE",
        [
            {"id": "f1", "label": "Nome completo", "type": "text", "required": True},
            {"id": "f2", "label": "Telefone", "type": "text", "required": True},
            {"id": "f3", "label": "Como conheceu a clínica?", "type": "select", "required": False, "options": ["Indicação", "Google", "Instagram", "Cartão de convênio"]},
        ],
    ),
    (
        "Avaliação do tratamento",
        "Feedback sobre o resultado e o atendimento",
        "FEEDBACK",
        [
            {"id": "f1", "label": "Nota do atendimento", "type": "number", "required": True},
            {"id": "f2", "label": "Comentário", "type": "textarea", "required": False},
        ],
    ),
    (
        "Anamnese infantil",
        "Ficha de anamnese para pacientes até 12 anos",
        "MEDICAL_HISTORY",
        [
            {"id": "f1", "label": "Uso de chupeta", "type": "checkbox", "required": True},
            {"id": "f2", "label": "Histórico de trauma", "type": "textarea", "required": False},
            {"id": "f3", "label": "Responsável", "type": "text", "required": True},
        ],
    ),
]

INSTRUMENTS = [
    ("Pinça de curetagem", "Mãos", "DEMO-INS-001", 200),
    ("Espelho de boca", "Mãos", "DEMO-INS-002", 200),
    ("Sonda periodontal", "Mãos", "DEMO-INS-003", 200),
    ("Curetagem Gracey 11/12", "Periódontia", "DEMO-INS-004", 150),
    ("Curetagem Gracey 13/14", "Periódontia", "DEMO-INS-005", 150),
    ("Condensador de gutta-percha", "Endodontia", "DEMO-INS-006", 120),
    ("Lentulo de canal", "Endodontia", "DEMO-INS-007", 120),
    ("Cabo de escova profilática", "Profilaxia", "DEMO-INS-008", 100),
    ("Contra-angulo", "Mãos", "DEMO-INS-009", 300),
    ("Jogo de espátulas", "Restauradora", "DEMO-INS-010", 250),
]

DEVICES = [
    ("Autoclave da esterilização", "AUTOCLAVE", "DEMO-DEV-001", "Sala de esterilização"),
    ("Compressor da sala 1", "COMPRESSOR", "DEMO-DEV-002", "Sala 1"),
    ("Sensor de radiografia", "XRAY", "DEMO-DEV-003", "Radiologia"),
    ("Cadeira odontológica 1", "DENTAL_CHAIR", "DEMO-DEV-004", "Sala 1"),
    ("Monitor de sinais vitais", "BP_MONITOR", "DEMO-DEV-005", "Recepção"),
]

HOLIDAYS = [
    ("2026-12-25", "Natal", False),
    ("2027-01-01", "Confraternização Universal", False),
    ("2027-04-21", "Tiradentes", True),
    ("2027-05-01", "Dia do Trabalho", True),
    ("2027-09-07", "Independência do Brasil", True),
    ("2027-11-02", "Finados", True),
    ("2027-11-15", "Proclamação da República", True),
    ("2027-12-25", "Natal", True),
]

# The clinic itself: a Brazilian practice, so the demo data reads in the same
# language as the interface (pt-BR) and the money is in reais.
CLINIC = {
    "name": "E. Smith Odontologia",
    "tagline": "Odontologia que cuida do seu sorriso",
    "phone": "(11) 98811-4318",
    "alternatePhone": "(11) 3255-7788",
    "email": "anarcoxd@tuta.io",
    "website": "https://www.esmithodontologia.com.br",
    "address": "Av. Paulista, 1578 — Bela Vista",
    "city": "São Paulo",
    "state": "SP",
    "pincode": "01310-200",
    "registrationNo": "CRO-SP 12345",
    "gstNumber": "12.345.678/0001-90",
    "panNumber": "ESM01234567",
    "bankName": "Banco do Brasil",
    "bankAccountNo": "001234567890",
    "bankIfsc": "BB01SP01",
    "upiId": "esmithodontologia@upi",
    "locale": "pt-BR",
    "country": "BR",
    "currency": "BRL",
    "timezone": "America/Sao_Paulo",
    "patientPortalEnabled": True,
}

# The password the demo staff members get. It follows the policy the script
# sets for the clinic: ten characters, with a capital, a small letter, a
# number and a symbol. The clinic administrator sets it; the person changes
# it at their first sign-in, which is what the second password is for.
DEMO_PASSWORD = "Demo@2026a"
DEMO_PASSWORD_NEW = "Demo@2026b"

WORKING_HOURS = {
    "monday": {"open": "08:00", "close": "19:00", "closed": False},
    "tuesday": {"open": "08:00", "close": "19:00", "closed": False},
    "wednesday": {"open": "08:00", "close": "19:00", "closed": False},
    "thursday": {"open": "08:00", "close": "19:00", "closed": False},
    "friday": {"open": "08:00", "close": "19:00", "closed": False},
    "saturday": {"open": "08:00", "close": "14:00", "closed": False},
    "sunday": {"open": None, "close": None, "closed": True},
}

TOOTH_CONDITIONS = [
    ("CARIES", "MODERATE"),
    ("FILLED", "MILD"),
    ("CROWN", "MILD"),
    ("BRIDGE", "MILD"),
    ("ROOT_CANAL", "MILD"),
    ("EXTRACTION", "MODERATE"),
    ("MISSING", "SEVERE"),
    ("FRACTURED", "SEVERE"),
    ("SENSITIVE", "MILD"),
    ("MOBILITY", "MODERATE"),
    ("ABSCESS", "SEVERE"),
    ("PERIODONTAL", "MODERATE"),
    ("IMPLANT", "MILD"),
]

ADULT_TEETH = [
    18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28,
    48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38,
]

COMPLAINTS = [
    "Dor ao mastigar no molar superior direito",
    "Sensibilidade ao frio e ao quente",
    "Sangueira nas gengivas ao escovar",
    "Cárie visível no dente anterior",
    "Dente quebrado ao comer",
    "Mau hálito e sabor desagradável",
    "Sensibilidade gengival ao frio",
    "Desgaste na zona oclusal",
    "Dente escurecido após trauma",
    "Dor no ouvido e na mandíbula",
    "Cavidade com restos de alimento",
    "Gengiva inflamada e inchada",
]

DIAGNOSES = [
    "Cárie dentária occlusal",
    "Cárie proximal",
    "Pulpite irreversível",
    "Necrose pulpar",
    "Gingivitis crónica",
    "Periodontite crónica moderada",
    "Fractura coronária",
    "Hipoplasia do esmalte",
    "Periapicalite crónica",
    "Abscesso periapical",
    "Desgaste dentário",
    "Mobilidade dentária grau II",
]

LAB_WORK = [
    ("CROWN", "Coroa de porcelana"),
    ("BRIDGE", "Ponte fixa de 3 elementos"),
    ("DENTURE", "Prótese total superior"),
    ("PARTIAL_DENTURE", "Prótese parcial removível"),
    ("IMPLANT_CROWN", "Coroa sobre implante"),
    ("VENEER", "Faceta de porcelana"),
    ("INLAY_ONLAY", "Onlay cerâmico"),
    ("NIGHT_GUARD", "Placa de mordida"),
    ("RETAINER", "Contentor ortodôntico"),
    ("ALIGNER", "Alinhador — série 2"),
    ("MODEL", "Modelo de estudo"),
]

INSURANCE_CLAIM_REASONS = [
    "Cárie com restauração em resina",
    "Tratamento de canal — dente 36",
    "Coroa de porcelana",
    "Extracção de terceiro molar",
    "Profilaxia e avaliação",
]

LOYALTY_TYPES = ["VISIT", "REFERRAL", "TREATMENT", "REDEMPTION", "BIRTHDAY", "SIGNUP"]


# --------------------------------------------------------------------------
# Helpers
# --------------------------------------------------------------------------

def iso_date(days_offset=0, base=None):
    base = base or datetime.date.today()
    return (base + datetime.timedelta(days=days_offset)).isoformat()


def iso_time(hour, minute=0):
    """The API wants HH:MM (24-hour), and refuses anything else."""
    return f"{hour:02d}:{minute:02d}"


def at(days_offset, hour, minute=0):
    """A datetime in the past or future, relative to today."""
    moment = datetime.datetime.now().replace(hour=hour, minute=minute, second=0, microsecond=0)
    return moment + datetime.timedelta(days=days_offset)


class Failure(Exception):
    """A step that could not be done."""


class Client:
    """A session against the API of the installation."""

    def __init__(self, base):
        self.base = base.rstrip("/")
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))
        self.count = 0

    def call(self, method, path, body=None):
        data = json.dumps(body).encode() if body is not None else None
        request = urllib.request.Request(self.base + path, data=data, method=method)
        request.add_header("Content-Type", "application/json")
        request.add_header("Origin", self.base)
        request.add_header("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) DentalMedic-DemoDataset")
        self.count += 1
        try:
            with self.opener.open(request, timeout=60) as response:
                return response.status, response.read().decode("utf-8", "replace")
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode("utf-8", "replace")
        except Exception as error:  # connection refused, timeout, ...
            return 0, str(error)

    def json(self, method, path, body=None):
        status, text = self.call(method, path, body)
        try:
            return status, json.loads(text) if text else {}
        except json.JSONDecodeError:
            return status, {"error": text[:300]}

    def login(self, email, password, attempts=3):
        """Signs in, waiting when the installation asks the caller to slow down.

        The sign-in is limited to a few tries a minute, so a script that has
        just run a few times can be told to come back later. That is not a
        failure of the installation: the answer is waited for.
        """
        for attempt in range(attempts):
            status, data = self.json(
                "POST", "/api/auth/sign-in/email", {"email": email, "password": password}
            )
            if status == 200:
                return True
            if status == 429 and attempt + 1 < attempts:
                print("o acesso está limitado a cinco tentativas por minuto; a esperar")
                time.sleep(65)
                continue
            raise Failure(f"login falhou: HTTP {status} {json.dumps(data)[:200]}")
        raise Failure("login falhou: o acesso continuou limitado")


def extract_id(data):
    """Finds the id in the many shapes the routes answer with."""
    if not isinstance(data, dict):
        return None
    if isinstance(data.get("id"), str):
        return data["id"]
    for key in (
        "data", "patient", "appointment", "invoice", "treatment", "procedure", "template",
        "instrument", "submission", "device", "survey", "plan", "log", "item", "order",
        "vendor", "policy", "claim", "payment", "record", "transaction",
    ):
        value = data.get(key)
        if isinstance(value, dict) and isinstance(value.get("id"), str):
            return value["id"]
        if isinstance(value, list) and value and isinstance(value[0], dict):
            if isinstance(value[0].get("id"), str):
                return value[0]["id"]
    for value in data.values():
        if isinstance(value, list) and value and isinstance(value[0], dict):
            if isinstance(value[0].get("id"), str):
                return value[0]["id"]
    return None


def mysql(query, container="dentalmedic-mysql-1"):
    """Runs a query against the MySQL container of the installation."""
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
        raise Failure(out.stderr.strip() or "a consulta ao MySQL falhou")
    return out.stdout.strip()


def sql(value):
    """Escapes a value for a statement of the script."""
    return str(value).replace("\\", "\\\\").replace("'", "''")


def short_hash(seed):
    """A short, stable suffix for the ids the script creates."""
    return hashlib.sha1(seed.encode()).hexdigest()[:12]


# --------------------------------------------------------------------------
# The dataset
# --------------------------------------------------------------------------

class Dataset:
    """Fills the clinic, keeping a count of what was created."""

    def __init__(self, client, rng):
        self.client = client
        self.rng = rng
        self.counts = {}
        self.failures = []
        self.ids = {}
        self.scheduled_slots = set()
        self.staff_emails = {}
        self.doctor_client = None
        self.notes = []

    def record(self, kind, amount=1):
        self.counts[kind] = self.counts.get(kind, 0) + amount

    def fail(self, kind, detail):
        self.failures.append({"kind": kind, "detail": detail[:400]})

    def post(self, kind, path, body=None, want=None, optional=False, client=None):
        """Creates a record. A refusal is collected, never fatal."""
        status, data = (client or self.client).json("POST", path, body)
        if status not in (200, 201):
            detail = f"{path} -> HTTP {status} {json.dumps(data, ensure_ascii=False)[:260]}"
            if optional:
                self.notes.append({"kind": kind, "detail": detail[:400]})
            else:
                self.fail(kind, detail)
            return None
        self.record(kind)
        found = extract_id(data)
        if want and found:
            self.ids[want] = found
        return found or data

    def put(self, kind, path, body):
        status, data = self.client.json("PUT", path, body)
        if status not in (200, 201):
            self.fail(
                kind,
                f"{path} -> HTTP {status} {json.dumps(data, ensure_ascii=False)[:260]}",
            )
            return False
        self.record(kind)
        return True

    def patch(self, kind, path, body):
        status, data = self.client.json("PATCH", path, body)
        if status not in (200, 201):
            self.fail(
                kind,
                f"{path} -> HTTP {status} {json.dumps(data, ensure_ascii=False)[:260]}",
            )
            return False
        self.record(kind)
        return True

    def get(self, path):
        status, data = self.client.json("GET", path)
        return data if status == 200 else None

    def doctor_session(self):
        """A session as one of the dentists of the clinic.

        The prescription route takes the dentist from the session, so a
        prescription can only be written by a dentist: an administrator with
        no staff record cannot sign one.
        """
        if self.doctor_client is not None:
            return self.doctor_client
        for key, email in self.staff_emails.items():
            if not key.startswith("doctor:"):
                continue
            client = Client(self.client.base)
            if not client.login(email, DEMO_PASSWORD):
                continue
            # The clinic administrator sets the password of a new member and
            # the person changes it at their first sign-in. Until that
            # happens the API refuses what the member does, so the change is
            # done here — the same way the person would do it.
            status, data = client.json(
                "POST",
                "/api/auth/change-password",
                {
                    "currentPassword": DEMO_PASSWORD,
                    "newPassword": DEMO_PASSWORD_NEW,
                    "revokeOtherSessions": True,
                },
            )
            if status != 200:
                self.notes.append(
                    {
                        "kind": "prescriptions",
                        "detail": f"o médico não pôde mudar a palavra-passe: HTTP {status}",
                    }
                )
                continue
            self.doctor_client = client
            return client
        return None

    def free_slot(self, doctor_id, date, hour, minute):
        """A slot the doctor is not already booked in — the API refuses the rest."""
        for _ in range(40):
            slot = (doctor_id, date, f"{hour:02d}:{minute:02d}")
            if slot not in self.scheduled_slots:
                self.scheduled_slots.add(slot)
                return slot
            minute += 15
            if minute >= 60:
                hour += 1
                minute = 0
            if hour > 18:
                hour, minute = 8, 0
        return None


# --- 1. the settings of the clinic -----------------------------------------

def module_settings(ds):
    client = ds.client
    body = {**CLINIC, "workingHours": json.dumps(WORKING_HOURS)}
    status, data = client.json("POST", "/api/settings/clinic", body)
    if status not in (200, 201):
        ds.fail(
            "settings.clinic",
            f"HTTP {status} {json.dumps(data, ensure_ascii=False)[:260]}",
        )
    else:
        ds.record("settings.clinic")

    # The rules the clinic asks of its own people.
    ds.post(
        "settings.security",
        "/api/settings/security",
        {
            "passwordMinLength": 10,
            "passwordRequireUppercase": True,
            "passwordRequireLowercase": True,
            "passwordRequireNumbers": True,
            "passwordRequireSpecialChars": True,
            "passwordExpiryDays": 180,
            "sessionTimeoutMinutes": 480,
            "maxLoginAttempts": 5,
            "lockoutDurationMinutes": 15,
            "requireTwoFactor": False,
        },
    )

    # The channels of communication and what each one says.
    ds.post(
        "settings.communications.sms",
        "/api/settings/communications",
        {
            "type": "sms",
            "settings": {
                "enabled": True,
                "provider": "MSG91",
                "senderId": "ESMITH",
                "countryCode": "+55",
            },
        },
    )
    ds.post(
        "settings.communications.email",
        "/api/settings/communications",
        {
            "type": "email",
            "settings": {
                "enabled": True,
                "host": "smtp.demo-dental.example.com",
                "port": 587,
                "username": "nao-responda@esmithodontologia.com.br",
                "fromName": "E. Smith Odontologia",
                "fromEmail": "nao-responda@esmithodontologia.com.br",
                "secure": True,
            },
        },
        optional=True,
    )
    ds.post(
        "settings.communications.reviews",
        "/api/settings/communications",
        {
            "type": "reviews",
            "settings": {"enabled": True, "autoRequestDays": 1, "minimumRating": 4},
        },
    )

    # The payment gateway, in test mode: the demo never charges anybody.
    ds.put(
        "settings.billing.gateway",
        "/api/settings/billing/gateway",
        {
            "provider": "RAZORPAY",
            "isEnabled": True,
            "isLiveMode": False,
            "razorpayKeyId": "rzp_test_DEMO0000000001",
            "razorpayKeySecret": "DEMO0000000000000000000000000",
        },
    )

    # The holidays of the year, fixed and repeating.
    for date, name, recurring in HOLIDAYS:
        ds.post(
            "settings.holidays",
            "/api/settings/holidays",
            {"date": f"{date}T00:00:00.000Z", "name": name, "isRecurring": recurring},
        )


# --- 2. the catalogue ------------------------------------------------------

def module_catalogue(ds):
    for code, name, category, duration, price in PROCEDURES:
        ds.post(
            "procedures",
            "/api/settings/procedures",
            {
                "code": code,
                "name": name,
                "category": category,
                "defaultDuration": duration,
                "basePrice": price,
                "description": f"Procedimento de exemplo — {name}",
            },
            want=f"proc:{code}",
        )
    for name, generic, category, form, strength in MEDICATIONS:
        ds.post(
            "medications",
            "/api/medications",
            {
                "name": name,
                "genericName": generic,
                "category": category,
                "form": form,
                "strength": strength,
            },
            want=f"med:{name}",
        )


# --- 3. the people ---------------------------------------------------------

def module_staff(ds):
    for first, last, role, specialisation, employee_id, email, phone in STAFF:
        ds.post(
            "staff",
            "/api/staff",
            {
                "firstName": first,
                "lastName": last,
                "email": email,
                "phone": phone,
                "role": role,
                "password": DEMO_PASSWORD,
                "employeeId": employee_id,
                "specialization": specialisation,
                "licenseNumber": f"CRO-{employee_id[-3:]}",
                "city": "São Paulo",
                "state": "SP",
                "joiningDate": iso_date(-ds.rng.randint(120, 900)),
                "salary": ds.rng.randint(4500, 16000),
            },
            want=f"staff:{employee_id}",
        )
        ds.staff_emails[f"doctor:{employee_id}" if role == "DOCTOR" else f"staff:{employee_id}"] = email


def module_patients(ds):
    for (
        first, last, gender, birth, phone, email, city, state, pincode,
        occupation, blood, conditions,
    ) in PATIENTS:
        body = {
            "firstName": first,
            "lastName": last,
            "dateOfBirth": birth,
            "gender": gender,
            "bloodGroup": blood,
            "phone": phone,
            "email": email,
            "address": f"Rua Exemplo, {ds.rng.randint(10, 999)}",
            "city": city,
            "state": state,
            "pincode": pincode,
            "aadharNumber": f"{ds.rng.randint(10000000000, 99999999999)}",
            "occupation": occupation,
            "referredBy": ds.rng.choice(
                ["Indicação de amigo", "Google", "Instagram", "Cartão de convênio", "Voluntário"]
            ),
            "emergencyContactName": ds.rng.choice(
                ["Marido", "Esposa", "Filho", "Filha", "Mãe", "Pai"]
            ),
            "emergencyContactPhone": f"11981{ds.rng.randint(20000, 99999)}",
            "emergencyContactRelation": ds.rng.choice(
                ["Cônjuge", "Filho", "Filha", "Pai", "Mãe"]
            ),
            "hasAllergies": "hasAllergies" in conditions,
            "drugAllergies": "Dipirona, penicilina" if "hasAllergies" in conditions else "",
            "foodAllergies": "Frutos secos" if "hasAllergies" in conditions else "",
            "hasDiabetes": "hasDiabetes" in conditions,
            "diabetesType": "Tipo 2" if "hasDiabetes" in conditions else "",
            "hasHypertension": "hasHypertension" in conditions,
            "hasHeartDisease": "hasHeartDisease" in conditions,
            "heartCondition": "Hipertensão arterial" if "hasHeartDisease" in conditions else "",
            "hasBleedingDisorder": "hasBleedingDisorder" in conditions,
            "hasAsthma": "hasAsthma" in conditions,
            "smokingStatus": ds.rng.choice(["NEVER", "FORMER", "CURRENT"]),
            "alcoholConsumption": ds.rng.choice(["NEVER", "OCCASIONAL", "REGULAR"]),
            "previousDentalWork": ds.rng.choice(
                ["Nenhum", "Restaurações", "Canal", "Extração"]
            ),
            "dentalAnxietyLevel": ds.rng.choice(["LOW", "MEDIUM", "HIGH"]),
            "familyDentalHistory": ds.rng.choice(
                ["História de cárie", "Doença periodontal", "Nenhuma"]
            ),
            "medicalHistory": (
                "Sem patologias relevantes." if not conditions else ", ".join(conditions)
            ),
            "additionalNotes": "Paciente de demonstração, criado pelo conjunto de dados de exemplo.",
        }
        ds.post("patients", "/api/patients", body, want=f"patient:{email}")


# --- 4. appointments -------------------------------------------------------

def module_appointments(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    doctor_keys = [key for key in ds.ids if key.startswith("staff:")]
    if not patient_keys or not doctor_keys:
        ds.fail("appointments", "sem pacientes ou médicos para marcar")
        return

    doctors = [ds.ids[key] for key in doctor_keys]
    upcoming = []

    # The history: created for a free slot and then moved back with PUT,
    # because the API refuses an appointment created in the past.
    for index in range(40):
        patient = ds.ids[ds.rng.choice(patient_keys)]
        doctor = ds.rng.choice(doctors)
        day = -ds.rng.randint(1, 150)
        hour = ds.rng.choice([9, 10, 11, 14, 15, 16, 17])
        minute = ds.rng.choice([0, 30])
        status = ds.rng.choices(
            ["COMPLETED", "COMPLETED", "COMPLETED", "CANCELLED", "NO_SHOW"],
            weights=[60, 12, 12, 10, 6],
        )[0]
        booking_day = iso_date(ds.rng.randint(1, 60))
        past_day = iso_date(day)
        # Two slots are taken: the one the appointment is booked for and the
        # one it is moved to — the doctor is busy in both.
        if not ds.free_slot(doctor, booking_day, hour, minute):
            continue
        if not ds.free_slot(doctor, past_day, hour, minute):
            continue
        body = {
            "patientId": patient,
            "doctorId": doctor,
            "scheduledDate": booking_day,
            "scheduledTime": iso_time(hour, minute),
            "duration": ds.rng.choice([30, 45, 60, 90]),
            "appointmentType": ds.rng.choice(
                ["CONSULTATION", "PROCEDURE", "FOLLOW_UP", "EMERGENCY", "CHECK_UP"]
            ),
            "priority": ds.rng.choice(["LOW", "NORMAL", "NORMAL", "HIGH", "URGENT"]),
            "chiefComplaint": ds.rng.choice(COMPLAINTS),
        }
        appointment_id = ds.post("appointments", "/api/appointments", body)
        if not appointment_id:
            continue
        update = {"scheduledDate": iso_date(day), "status": status}
        if status == "CANCELLED":
            update["notes"] = ds.rng.choice(
                ["O paciente desmarcou", "Reagendamento pedido", "Consulta presencial cancelada"]
            )
        ds.put("appointments.history", f"/api/appointments/{appointment_id}", update)

    # The agenda of today and of the days ahead.
    for index in range(24):
        patient = ds.ids[ds.rng.choice(patient_keys)]
        doctor = ds.rng.choice(doctors)
        day = ds.rng.choice([0, 0, 1, 1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30])
        hour = ds.rng.choice([8, 9, 10, 11, 13, 14, 15, 16, 17, 18])
        minute = ds.rng.choice([0, 30])
        date = iso_date(day)
        if not ds.free_slot(doctor, date, hour, minute):
            continue
        body = {
            "patientId": patient,
            "doctorId": doctor,
            "scheduledDate": date,
            "scheduledTime": iso_time(hour, minute),
            "duration": ds.rng.choice([30, 45, 60, 90]),
            "appointmentType": ds.rng.choice(
                ["CONSULTATION", "PROCEDURE", "FOLLOW_UP", "EMERGENCY", "CHECK_UP"]
            ),
            "priority": ds.rng.choice(["LOW", "NORMAL", "NORMAL", "HIGH"]),
            "chiefComplaint": ds.rng.choice(COMPLAINTS),
        }
        appointment_id = ds.post("appointments", "/api/appointments", body)
        if appointment_id:
            upcoming.append(appointment_id)

    # A few of them are confirmed, the rest are still to be confirmed.
    for appointment_id in upcoming[:8]:
        ds.put(
            "appointments.confirmed",
            f"/api/appointments/{appointment_id}",
            {"status": "CONFIRMED"},
        )

    # The waiting list: people who could not be seen yet. A patient can only
    # be on it once.
    for key in ds.rng.sample(patient_keys, min(8, len(patient_keys))):
        patient = ds.ids[key]
        ds.post(
            "waitlist",
            "/api/appointments/waitlist",
            {
                "patientId": patient,
                "doctorId": ds.rng.choice(doctors),
                "preferredDays": ds.rng.sample(
                    ["monday", "tuesday", "wednesday", "thursday", "friday"], 2
                ),
                "preferredTime": ds.rng.choice(["morning", "afternoon", "evening"]),
                "notes": "Cliente em espera — pedido pelo telefone.",
            },
        )
    ds.ids["upcoming_appointments"] = upcoming


# --- 5. clinical records ---------------------------------------------------

def module_clinical(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    procedure_keys = [key for key in ds.ids if key.startswith("proc:")]
    doctor_keys = [key for key in ds.ids if key.startswith("staff:")]
    if not patient_keys or not procedure_keys:
        ds.fail("clinical", "sem pacientes ou procedimentos")
        return

    doctors = [ds.ids[key] for key in doctor_keys]

    # The chart of every patient: several teeth with different conditions.
    for key in patient_keys:
        patient = ds.ids[key]
        for _ in range(ds.rng.randint(2, 6)):
            tooth = ds.rng.choice(ADULT_TEETH)
            condition, severity = ds.rng.choice(TOOTH_CONDITIONS)
            ds.post(
                "dental-chart",
                "/api/dental-chart",
                {
                    "patientId": patient,
                    "toothNumber": tooth,
                    "condition": condition,
                    "severity": severity,
                    "notes": "Situação clínica de demonstração.",
                },
            )

    # Treatments: most of them finished, which means started and completed.
    for index in range(36):
        patient = ds.ids[ds.rng.choice(patient_keys)]
        procedure = ds.ids[ds.rng.choice(procedure_keys)]
        doctor = ds.rng.choice(doctors)
        state = ds.rng.choices(
            ["completed", "completed", "completed", "in_progress", "planned", "cancelled"],
            weights=[50, 20, 10, 10, 5, 5],
        )[0]
        body = {
            "patientId": patient,
            "procedureId": procedure,
            "doctorId": doctor,
            "toothNumbers": str(ds.rng.choice(ADULT_TEETH)),
            "chiefComplaint": ds.rng.choice(COMPLAINTS),
            "diagnosis": ds.rng.choice(DIAGNOSES),
            "findings": "Lesão visível na radiografia, sem sinais de o canal.",
            "cost": ds.rng.choice([180, 320, 450, 720, 1200, 2400]),
            "followUpRequired": ds.rng.random() < 0.25,
        }
        if body["followUpRequired"]:
            body["followUpDate"] = at(ds.rng.randint(10, 60), 9).isoformat()
        treatment_id = ds.post("treatments", "/api/treatments", body)
        if not treatment_id:
            continue
        if state == "cancelled":
            ds.put(
                "treatments.cancelled", f"/api/treatments/{treatment_id}", {"status": "CANCELLED"}
            )
            continue
        if state in ("completed", "in_progress"):
            ds.post("treatments.started", f"/api/treatments/{treatment_id}/start", {})
        if state == "completed":
            ds.post(
                "treatments.completed",
                f"/api/treatments/{treatment_id}/complete",
                {
                    "procedureNotes": "Procedimento realizado sem intercorrências.",
                    "materialsUsed": "Resina composta, matriz de Mylar, anestésico.",
                },
            )

    # Treatment plans, with their items.
    for index in range(12):
        patient = ds.ids[ds.rng.choice(patient_keys)]
        items = []
        chosen = ds.rng.sample(
            procedure_keys, min(ds.rng.randint(1, 4), len(procedure_keys))
        )
        for procedure in chosen:
            items.append(
                {
                    "procedureId": ds.ids[procedure],
                    "toothNumber": str(ds.rng.choice(ADULT_TEETH)),
                    "estimatedCost": ds.rng.choice([320, 480, 720, 1200, 2400]),
                    "priority": ds.rng.randint(1, 3),
                }
            )
        status = ds.rng.choice(["PROPOSED", "ACCEPTED", "IN_PROGRESS", "COMPLETED", "DRAFT"])
        plan_id = ds.post(
            "treatment-plans",
            "/api/treatment-plans",
            {
                "patientId": patient,
                "title": f"Plano de tratamento {index + 1}",
                "notes": "Plano proposto na consulta de avaliação.",
                "startDate": iso_date(-ds.rng.randint(5, 90)),
                "expectedEndDate": iso_date(ds.rng.randint(10, 120)),
                "items": items,
            },
        )
        if plan_id and status != "DRAFT":
            ds.put(
                "treatment-plans.status",
                f"/api/treatment-plans/{plan_id}",
                {
                    "status": status,
                    "consentGiven": status in ("ACCEPTED", "IN_PROGRESS", "COMPLETED"),
                },
            )

    # Prescriptions, with the medicines on them. They are written by a
    # dentist: the route takes the dentist from the session.
    medication_keys = [key for key in ds.ids if key.startswith("med:")]
    doctor_client = ds.doctor_session()
    if doctor_client is None:
        ds.fail("prescriptions", "não foi possível iniciar sessão como médico")
    for index in range(24):
        if doctor_client is None:
            break
        patient = ds.ids[ds.rng.choice(patient_keys)]
        meds = []
        for _ in range(ds.rng.randint(1, 3)):
            med_key = ds.rng.choice(medication_keys)
            meds.append(
                {
                    "medicationId": ds.ids[med_key],
                    "medicationName": med_key.replace("med:", ""),
                    "dosage": ds.rng.choice(
                        [
                            "1 cp de 8 em 8 h",
                            "1 cp de 12 em 12 h",
                            "2 cp de 8 em 8 h",
                            "15 ml de 6 em 6 h",
                        ]
                    ),
                    "frequency": ds.rng.choice(["8/8 h", "12/12 h", "6/6 h", "SOS"]),
                    "duration": ds.rng.choice(["5 dias", "7 dias", "10 dias", "14 dias"]),
                    "instructions": "Depois das refeições.",
                }
            )
        ds.post(
            "prescriptions",
            "/api/prescriptions",
            client=doctor_client,
            body={
                "patientId": patient,
                "diagnosis": ds.rng.choice(DIAGNOSES),
                "validUntil": at(ds.rng.randint(5, 40), 9).isoformat(),
                "medications": meds,
                "notes": "Traga o receituário na próxima consulta.",
            },
        )


# --- 6. money --------------------------------------------------------------

def module_billing(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    procedure_keys = [key for key in ds.ids if key.startswith("proc:")]
    if not patient_keys:
        ds.fail("billing", "sem pacientes")
        return

    invoices = []
    for index in range(35):
        patient = ds.ids[ds.rng.choice(patient_keys)]
        items = []
        for _ in range(ds.rng.randint(1, 3)):
            procedure_key = ds.rng.choice(procedure_keys)
            items.append(
                {
                    "description": PROCEDURE_NAMES.get(
                        procedure_key, "Procedimento de demonstração"
                    ),
                    "quantity": ds.rng.randint(1, 3),
                    "unitPrice": ds.rng.choice([180, 320, 450, 480, 720, 1200, 2400]),
                }
            )
        days = -ds.rng.randint(1, 150)
        status = ds.rng.choices(
            ["PAID", "PARTIALLY_PAID", "PENDING", "OVERDUE", "DRAFT", "CANCELLED"],
            weights=[40, 15, 20, 15, 5, 5],
        )[0]
        body = {
            "patientId": patient,
            "items": items,
            "discountType": ds.rng.choice([None, "PERCENTAGE", "FIXED"]),
            "discountValue": ds.rng.choice([0, 5, 10, 50]),
            "cgstRate": 9,
            "sgstRate": 9,
            "dueDate": at(days + ds.rng.randint(15, 45), 12).isoformat(),
            "paymentTermDays": 30,
            "notes": "Fatura de demonstração.",
        }
        invoice_id = ds.post("invoices", "/api/invoices", body)
        if invoice_id:
            invoices.append((invoice_id, patient, status))

    # The payments against those invoices.
    for invoice_id, patient, status in invoices:
        if status in ("CANCELLED", "DRAFT"):
            continue
        invoice = ds.get(f"/api/invoices/{invoice_id}") or {}
        data = invoice.get("data") if isinstance(invoice.get("data"), dict) else invoice
        total = float(data.get("totalAmount") or 0)
        if not total:
            continue
        if status == "PAID":
            amount = total
        elif status == "PARTIALLY_PAID":
            amount = round(total * 0.5, 2)
        else:
            amount = round(total * 0.3, 2)
        if amount <= 0:
            continue
        ds.post(
            "payments",
            f"/api/invoices/{invoice_id}/payments",
            {
                "amount": amount,
                "paymentMethod": ds.rng.choice(
                    ["CASH", "CARD", "UPI", "BANK_TRANSFER", "CHEQUE", "ONLINE", "WALLET"]
                ),
                "paymentDate": at(-ds.rng.randint(0, 100), 14).isoformat(),
                "notes": "Pagamento de demonstração.",
            },
        )

    # Payment plans for the bigger invoices that are still open — a paid
    # invoice has nothing to pay in instalments.
    for invoice_id, patient, status in invoices:
        if status in ("PAID", "CANCELLED", "DRAFT"):
            continue
        invoice = ds.get(f"/api/invoices/{invoice_id}") or {}
        data = invoice.get("data") if isinstance(invoice.get("data"), dict) else invoice
        total = float(data.get("totalAmount") or 0)
        if total < 500:
            continue
        ds.post(
            "payment-plans",
            "/api/payment-plans",
            {
                "invoiceId": invoice_id,
                "frequency": ds.rng.choice(["MONTHLY", "WEEKLY", "BIWEEKLY"]),
                "downPayment": round(total * 0.3, 2),
                "interestRate": ds.rng.choice([0, 1.5, 2.0]),
                "startDate": at(ds.rng.randint(-30, 10), 9).isoformat(),
                "installments": ds.rng.randint(3, 6),
            },
        )

    # Payment links, for the invoices that are still open.
    for invoice_id, patient, status in invoices:
        if status not in ("PENDING", "OVERDUE", "PARTIALLY_PAID"):
            continue
        ds.post("payment-links", "/api/payments/link", {"invoiceId": invoice_id})


# --- 7. insurance ----------------------------------------------------------

def module_insurance(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    insurers = []
    for code, name, provider in INSURERS:
        insurer_id = ds.post(
            "insurance-providers",
            "/api/insurance-providers",
            {
                "name": name,
                "code": code,
                "contactPhone": f"1132{ds.rng.randint(100000, 999999)}",
                "contactEmail": f"contato@{provider.lower().replace(' ', '')}.example.com.br",
            },
            want=f"insurer:{code}",
        )
        if insurer_id:
            insurers.append((insurer_id, name))

    policies = []
    for key in ds.rng.sample(patient_keys, min(12, len(patient_keys))):
        if not insurers:
            break
        insurer_id, name = ds.rng.choice(insurers)
        policy_id = ds.post(
            "patient-insurance",
            f"/api/patients/{ds.ids[key]}/insurance",
            {
                "providerId": insurer_id,
                "policyNumber": f"{ds.rng.randint(100000, 999999)}-{ds.rng.randint(10, 99)}",
                "memberId": f"MBR{ds.rng.randint(10000, 99999)}",
                "subscriberName": "Titular do plano",
                "effectiveDate": iso_date(-ds.rng.randint(60, 900)),
                "expiryDate": iso_date(ds.rng.randint(30, 700)),
                "coveragePercentage": ds.rng.choice([50, 70, 80, 90, 100]),
            },
        )
        if policy_id:
            policies.append((policy_id, ds.ids[key], name))

    # Claims against those policies.
    for policy_id, patient, insurer_name in policies[:10]:
        claim_id = ds.post(
            "insurance-claims",
            "/api/insurance-claims",
            {
                "patientId": patient,
                "insuranceProvider": insurer_name,
                "policyNumber": f"{ds.rng.randint(100000, 999999)}-{ds.rng.randint(10, 99)}",
                "claimAmount": ds.rng.choice([320, 480, 780, 1200, 2400]),
                "invoiceIds": [],
                "notes": ds.rng.choice(INSURANCE_CLAIM_REASONS),
            },
        )
        if claim_id:
            # The claim walks the states it is allowed to walk: DRAFT to
            # SUBMITTED, and from there to the state it settles in.
            target = ds.rng.choice(
                ["UNDER_REVIEW", "APPROVED", "PARTIALLY_APPROVED", "REJECTED", "SETTLED"]
            )
            chain = ["SUBMITTED"]
            if target == "APPROVED":
                chain.append("APPROVED")
            elif target == "SETTLED":
                chain.extend(["APPROVED", "SETTLED"])
            elif target in ("PARTIALLY_APPROVED", "REJECTED", "UNDER_REVIEW"):
                chain.append(target)
            for step in chain:
                body = {"status": step}
                if step == "PARTIALLY_APPROVED":
                    # A partial approval says how much was approved.
                    body["approvedAmount"] = round(ds.rng.choice([320, 480, 780]), 2)
                if not ds.put(
                    "insurance-claims.status",
                    f"/api/insurance-claims/{claim_id}",
                    body,
                ):
                    break

    # Pre-authorisations.
    procedure_ids = [ds.ids[key] for key in procedure_keys_of(ds)]
    for policy_id, patient, insurer_name in policies[:6]:
        ds.post(
            "pre-authorizations",
            "/api/pre-authorizations",
            {
                "patientId": patient,
                "insurancePolicyId": policy_id,
                "procedures": ds.rng.sample(procedure_ids, min(2, len(procedure_ids))),
                "estimatedCost": ds.rng.choice([1200, 2400, 3800]),
                "notes": "Pré-autorização de demonstração.",
            },
        )


def procedure_keys_of(ds):
    return [key for key in ds.ids if key.startswith("proc:")]


# --- 8. stock --------------------------------------------------------------

def module_inventory(ds):
    categories = []
    for name, description in INVENTORY_CATEGORIES:
        category_id = ds.post(
            "inventory-categories",
            "/api/inventory/categories",
            {"name": name, "description": description},
            want=f"cat:{name}",
        )
        if category_id:
            categories.append(category_id)

    items = []
    for sku, name, category_index, unit, item_type, stock, minimum, reorder, cost, price in INVENTORY_ITEMS:
        item_id = ds.post(
            "inventory-items",
            "/api/inventory/items",
            {
                "sku": sku,
                "name": name,
                "categoryId": (
                    categories[category_index] if category_index < len(categories) else None
                ),
                "unit": unit,
                "itemType": item_type,
                "currentStock": stock,
                "minimumStock": minimum,
                "reorderLevel": reorder,
                "purchasePrice": cost,
                "sellingPrice": price,
                "description": f"Item de demonstração — {name}",
            },
            want=f"item:{sku}",
        )
        if item_id:
            items.append((item_id, cost, sku, name, stock))

    # The movements of stock. What leaves the stock cannot be more than what
    # is in it, so the script keeps the count as it goes.
    for item_id, cost, sku, name, stock in items:
        available = stock
        for _ in range(ds.rng.randint(1, 3)):
            kind = ds.rng.choice(
                [
                    "PURCHASE",
                    "SALE",
                    "ADJUSTMENT_IN",
                    "ADJUSTMENT_OUT",
                    "DAMAGED",
                    "EXPIRED",
                    "RETURNED",
                    "CONSUMPTION",
                ]
            )
            quantity = ds.rng.randint(1, 12)
            if kind in (
                "SALE",
                "ADJUSTMENT_OUT",
                "DAMAGED",
                "EXPIRED",
                "RETURNED",
                "CONSUMPTION",
            ):
                if available <= 0:
                    # Nothing left to take out: the entry comes in instead.
                    kind = "PURCHASE"
                    available += quantity
                else:
                    quantity = max(1, min(quantity, available))
                    available -= quantity
            else:
                available += quantity
            ds.post(
                "stock-transactions",
                "/api/inventory/transactions",
                {
                    "type": kind,
                    "itemId": item_id,
                    "quantity": quantity,
                    "unitPrice": cost,
                    "transactionDate": at(-ds.rng.randint(1, 120), 11).isoformat(),
                    "referenceType": "DEMO",
                    "notes": "Movimento de demonstração.",
                },
            )

    # The suppliers.
    suppliers = []
    for code, name, phone, email, status in SUPPLIERS:
        supplier_id = ds.post(
            "suppliers",
            "/api/inventory/suppliers",
            {
                "code": code,
                "name": name,
                "phone": phone,
                "email": email,
                "status": status,
                "contactPerson": "Comercial",
                "address": "São Paulo - SP",
            },
            want=f"supplier:{code}",
        )
        if supplier_id:
            suppliers.append(supplier_id)

    # The purchase orders, in every stage.
    for index in range(8):
        if not suppliers:
            break
        order_items = []
        for item_id, cost, sku, name, _stock in ds.rng.sample(items, min(3, len(items))):
            order_items.append(
                {"itemId": item_id, "quantity": ds.rng.randint(5, 40), "unitPrice": cost}
            )
        status = ds.rng.choice(
            ["DRAFT", "SUBMITTED", "APPROVED", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED"]
        )
        order_id = ds.post(
            "purchase-orders",
            "/api/inventory/purchase-orders",
            {
                "supplierId": ds.rng.choice(suppliers),
                "items": order_items,
                "notes": "Encomenda de demonstração.",
                "expectedDate": iso_date(ds.rng.randint(5, 40)),
            },
        )
        if order_id and status != "DRAFT":
            # The order walks the states it is allowed to walk: DRAFT to
            # SUBMITTED, to APPROVED, to ORDERED, and only then is it
            # received.
            chain = ["SUBMITTED", "APPROVED", "ORDERED"]
            if status == "PARTIALLY_RECEIVED":
                chain.append("PARTIALLY_RECEIVED")
            elif status == "RECEIVED":
                chain.append("RECEIVED")
            for step in chain:
                if not ds.put(
                    "purchase-orders.status",
                    f"/api/inventory/purchase-orders/{order_id}",
                    {"status": step},
                ):
                    break
        if order_id and status in ("RECEIVED", "PARTIALLY_RECEIVED"):
            ds.post(
                "purchase-orders.receive",
                f"/api/inventory/purchase-orders/{order_id}/receive",
                {
                    "items": [
                        {"itemId": item["itemId"], "quantity": item["quantity"]}
                        for item in order_items
                    ],
                    "notes": "Receção de demonstração.",
                },
            )


# --- 9. the laboratory -----------------------------------------------------

def module_lab(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    vendors = []
    for name, phone, email, specialisations, status in LAB_VENDORS:
        vendor_id = ds.post(
            "lab-vendors",
            "/api/lab-vendors",
            {
                "name": name,
                "phone": phone,
                "email": email,
                "specializations": specialisations,
                "status": status,
                "contactPerson": "Responsável técnico",
                "address": "São Paulo - SP",
            },
            want=f"lab:{name}",
        )
        if vendor_id:
            vendors.append(vendor_id)

    if not vendors or not patient_keys:
        ds.fail("lab", "sem laboratórios ou pacientes")
        return

    # Orders in every stage — several of them still active.
    for index in range(14):
        work_type, description = ds.rng.choice(LAB_WORK)
        status = ds.rng.choices(
            [
                "CREATED",
                "SENT_TO_LAB",
                "IN_PROGRESS",
                "QUALITY_CHECK",
                "READY",
                "DELIVERED",
                "FITTED",
                "REMAKE_REQUIRED",
            ],
            weights=[8, 12, 18, 10, 10, 18, 18, 6],
        )[0]
        order_id = ds.post(
            "lab-orders",
            "/api/lab-orders",
            {
                "patientId": ds.ids[ds.rng.choice(patient_keys)],
                "labVendorId": ds.rng.choice(vendors),
                "workType": work_type,
                "description": description,
                "toothNumbers": str(ds.rng.choice(ADULT_TEETH)),
                "orderDate": at(-ds.rng.randint(1, 60), 11).isoformat(),
                "expectedDate": at(ds.rng.randint(-5, 30), 11).isoformat(),
                "estimatedCost": ds.rng.choice([450, 780, 1200, 2400, 3800]),
                "notes": "Trabalho de laboratório de demonstração.",
            },
        )
        if order_id and status != "CREATED":
            ds.patch(
                "lab-orders.status",
                f"/api/lab-orders/{order_id}/status",
                {
                    "status": status,
                    "notes": "Actualização de demonstração do estado do trabalho.",
                },
            )


# --- 10. the relationships with the patients -------------------------------

def module_crm(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]

    plan_ids = []
    for name, description, price, duration, benefits, discount in MEMBERSHIP_PLANS:
        plan_id = ds.post(
            "membership-plans",
            "/api/memberships/plans",
            {
                "name": name,
                "description": description,
                "price": price,
                "duration": duration,
                "benefits": [{"description": benefit} for benefit in benefits],
                "discountPercent": discount,
            },
            want=f"plan:{name}",
        )
        if plan_id:
            plan_ids.append(plan_id)

    for key in ds.rng.sample(patient_keys, min(10, len(patient_keys))):
        if not plan_ids:
            break
        ds.post(
            "memberships",
            "/api/memberships/enroll",
            {
                "patientId": ds.ids[key],
                "planId": ds.rng.choice(plan_ids),
                "autoRenew": ds.rng.random() < 0.7,
            },
        )

    for key in ds.rng.sample(patient_keys, min(18, len(patient_keys))):
        ds.post(
            "loyalty",
            "/api/loyalty",
            {
                "patientId": ds.ids[key],
                "points": ds.rng.choice([50, 100, 150, 250]),
                "type": ds.rng.choice(LOYALTY_TYPES),
                "description": "Movimento de fidelidade de demonstração.",
            },
        )

    for key in ds.rng.sample(patient_keys, min(8, len(patient_keys))):
        ds.post(
            "referrals",
            "/api/referrals",
            {
                "referrerPatientId": ds.ids[key],
                "referredName": f"Nome Indicado {ds.rng.randint(1, 99)}",
                "referredPhone": f"11981{ds.rng.randint(20000, 99999)}",
                "rewardType": ds.rng.choice(["POINTS", "DISCOUNT", "CREDIT"]),
                "rewardValue": ds.rng.choice([50, 100, 200]),
            },
        )

    # What each patient wants to receive.
    for key in patient_keys:
        ds.put(
            "communication-preferences",
            f"/api/patients/{ds.ids[key]}/communication-preferences",
            {
                "smsEnabled": True,
                "emailEnabled": True,
                "whatsappEnabled": ds.rng.random() < 0.4,
                "preferredChannel": ds.rng.choice(["SMS", "EMAIL", "WHATSAPP", "IN_APP"]),
                "preferredLanguage": ds.rng.choice(["pt-BR", "en-US", "en-IN"]),
                "appointmentReminders": True,
                "paymentReminders": True,
                "birthdayWishes": ds.rng.random() < 0.8,
                "promotionalMessages": ds.rng.random() < 0.4,
                "dndRegistered": False,
            },
        )


# --- 11. communication -----------------------------------------------------

def module_communication(ds):
    for name, category, channel, content in COMMUNICATION_TEMPLATES:
        ds.post(
            "communication-templates",
            "/api/communications/templates",
            {
                "name": name,
                "category": category,
                "channel": channel,
                "content": content,
                "isActive": True,
            },
            want=f"template:{name}",
        )

    for title, survey_type, trigger, questions in SURVEYS:
        ds.post(
            "surveys",
            "/api/communications/surveys",
            {
                "title": title,
                "surveyType": survey_type,
                "triggerType": trigger,
                "questions": [
                    {"question": q, "type": t, "required": r} for q, t, r in questions
                ],
                "isActive": True,
            },
        )

    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    for index in range(4):
        if not patient_keys:
            break
        recipients = []
        for key in ds.rng.sample(patient_keys, min(6, len(patient_keys))):
            phone = PATIENTS[patient_keys.index(key)][4]
            recipients.append(
                {
                    "phone": phone,
                    "message": "Aviso de demonstração: a sua consulta está marcada.",
                    "patientId": ds.ids[key],
                }
            )
        ds.post(
            "bulk-communications",
            "/api/communications/sms/bulk",
            {"name": f"Campanha de demonstração {index + 1}", "recipients": recipients},
        )

    # The automations of the clinic, with their trigger and their action.
    for name, trigger, action in MARKETING_AUTOMATIONS:
        ds.post(
            "marketing-automations",
            "/api/communications/automations",
            {
                "name": name,
                "trigger": trigger,
                "action": action,
                "isActive": True,
            },
        )


# --- 12. the people of the clinic -----------------------------------------

def module_hr(ds):
    staff_keys = [key for key in ds.ids if key.startswith("staff:")]
    for key in staff_keys:
        staff_id = ds.ids[key]
        for day in range(-20, 1):
            if ds.rng.random() < 0.18:
                continue
            status = ds.rng.choices(
                ["PRESENT", "LATE", "HALF_DAY", "ABSENT", "ON_LEAVE"],
                weights=[70, 12, 6, 5, 7],
            )[0]
            body = {
                "staffId": staff_id,
                "date": iso_date(day),
                "status": status,
                "notes": "Registo de assiduidade de demonstração.",
            }
            if status in ("PRESENT", "LATE"):
                body["clockIn"] = at(day, 8, ds.rng.choice([0, 5, 15, 30])).isoformat()
                body["clockOut"] = at(day, 17, ds.rng.choice([0, 15, 30])).isoformat()
            ds.post("attendance", "/api/staff/attendance", body)

        # The shifts of the week, replaced as a whole.
        shifts = [
            {
                "dayOfWeek": day,
                "startTime": "08:00",
                "endTime": "17:00" if day < 6 else "14:00",
            }
            for day in range(0, 7)
            if not (day == 6 and ds.rng.random() < 0.5)
        ]
        ds.put("shifts", f"/api/staff/{staff_id}/shifts", {"shifts": shifts})

        # The leave of a person cannot overlap itself.
        taken = []
        for _ in range(ds.rng.randint(0, 2)):
            start = -ds.rng.randint(1, 60)
            end = start + ds.rng.randint(1, 3)
            if any(not (end < a or start > b) for a, b in taken):
                continue
            taken.append((start, end))
            ds.post(
                "leaves",
                "/api/staff/leaves",
                {
                    "staffId": staff_id,
                    "leaveType": ds.rng.choice(
                        ["CASUAL", "SICK", "EARNED", "MATERNITY", "PATERNITY"]
                    ),
                    "startDate": iso_date(start),
                    "endDate": iso_date(end),
                    "reason": "Licença de demonstração.",
                },
            )


# --- 13. the equipment -----------------------------------------------------

def module_equipment(ds):
    for name, category, serial, cycles in INSTRUMENTS:
        ds.post(
            "instruments",
            "/api/sterilization/instruments",
            {
                "name": name,
                "category": category,
                "serialNumber": serial,
                "maxCycles": cycles,
            },
            want=f"instrument:{serial}",
        )

    for key in list(ds.ids):
        if not key.startswith("instrument:"):
            continue
        instrument_id = ds.ids[key]
        for _ in range(ds.rng.randint(1, 3)):
            result = ds.rng.choices(["PASS", "FAIL", "PENDING"], weights=[85, 5, 10])[0]
            ds.post(
                "sterilization-logs",
                "/api/sterilization/logs",
                {
                    "instrumentId": instrument_id,
                    "method": ds.rng.choice(["AUTOCLAVE", "DRY_HEAT", "CHEMICAL"]),
                    "temperature": ds.rng.choice([121, 134, 160, 180]),
                    "pressure": ds.rng.choice([1.5, 2.0, 3.0]),
                    "duration": ds.rng.choice([15, 30, 45]),
                    "result": result,
                    "startedAt": at(-ds.rng.randint(1, 90), 7).isoformat(),
                },
            )

    for name, device_type, serial, location in DEVICES:
        ds.post(
            "devices",
            "/api/devices/register",
            {"name": name, "type": device_type, "serialNumber": serial, "location": location},
            want=f"device:{serial}",
        )


# --- 14. forms and video consultations -------------------------------------

def module_forms(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    for name, description, form_type, fields in FORMS:
        template_id = ds.post(
            "form-templates",
            "/api/settings/forms",
            {
                "name": name,
                "description": description,
                "type": form_type,
                "fields": fields,
                "isActive": True,
            },
            want=f"form:{name}",
        )
        if not template_id:
            continue
        for key in ds.rng.sample(patient_keys, min(3, len(patient_keys))):
            data = {}
            for field in fields:
                if field["type"] == "yes_no":
                    data[field["id"]] = "Sim" if ds.rng.random() < 0.4 else "Não"
                elif field["type"] == "rating":
                    data[field["id"]] = ds.rng.randint(3, 5)
                elif field["type"] == "nps":
                    data[field["id"]] = ds.rng.randint(7, 10)
                elif field["type"] == "date":
                    data[field["id"]] = iso_date(-ds.rng.randint(1, 60))
                elif field["type"] == "select":
                    data[field["id"]] = (field.get("options") or [""])[0]
                else:
                    data[field["id"]] = (
                        f"Resposta de demonstração — {field['label'].lower()}"
                    )
            ds.post(
                "form-submissions",
                "/api/forms",
                {"templateId": template_id, "patientId": ds.ids[key], "data": data},
            )


def module_video(ds):
    patient_keys = [key for key in ds.ids if key.startswith("patient:")]
    doctor_keys = [key for key in ds.ids if key.startswith("staff:")]
    appointments = ds.ids.get("upcoming_appointments") or []
    if not patient_keys or not doctor_keys or not appointments:
        ds.fail("video", "sem pacientes, médicos ou consultas para as teleconsultas")
        return
    for appointment_id in ds.rng.sample(appointments, min(6, len(appointments))):
        ds.post(
            "video-consultations",
            "/api/video/consultations",
            {
                "appointmentId": appointment_id,
                "patientId": ds.ids[ds.rng.choice(patient_keys)],
                "doctorId": ds.ids[ds.rng.choice(doctor_keys)],
                "scheduledAt": at(ds.rng.randint(-20, 20), 15).isoformat(),
                "notes": "Teleconsulta de demonstração.",
            },
        )


# --------------------------------------------------------------------------
# The temporary administrator
# --------------------------------------------------------------------------

# The roots of the demo dataset: the records the script creates that have a
# mark of their own. Everything else hangs off them.
DEMO_ROOTS = [
    ("Procedure", "code LIKE 'DEMO-%'"),
    ("InventoryItem", "sku LIKE 'DEMO-%'"),
    ("InventoryCategory", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, _ in INVENTORY_CATEGORIES) + ")"),
    ("Supplier", "code LIKE 'DEMO-%'"),
    ("LabVendor", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, *_ in LAB_VENDORS) + ")"),
    ("InsuranceProviderMaster", "code LIKE 'DEMO-%'"),
    ("Medication", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, *_ in MEDICATIONS) + ")"),
    ("MembershipPlan", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, *_ in MEMBERSHIP_PLANS) + ")"),
    ("CommunicationTemplate", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, *_ in COMMUNICATION_TEMPLATES) + ")"),
    ("Survey", "title IN (" + ", ".join(
        "'" + sql(title) + "'" for title, *_ in SURVEYS) + ")"),
    ("FormTemplate", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, *_ in FORMS) + ")"),
    ("Instrument", "serialNumber LIKE 'DEMO-%'"),
    ("Device", "serialNumber LIKE 'DEMO-%'"),
    ("MarketingAutomation", "name IN (" + ", ".join(
        "'" + sql(name) + "'" for name, *_ in MARKETING_AUTOMATIONS) + ")"),
    ("Holiday", "date IN (" + ", ".join(
        "'" + date + "'" for date, _name, _r in HOLIDAYS) + ")"),
    ("Staff", "email LIKE '%@esmithodontologia.com.br'"),
    ("Patient", "email LIKE '%@example.com.br'"),
]


def clean_demo_dataset(hospital_id, container):
    """Removes everything the demo dataset created, and nothing else.

    The rows of the demo are not all reachable through a single column: the
    appointments point at the patient and carry no mark of their own. So the
    foreign keys are walked: the rows of the demo are collected, then the rows
    that point at them, and as many levels as needed. The foreign key checks
    are off while it works, so the order does not matter.
    """
    def run(statement):
        script = (
            'export MYSQL_PWD="$MYSQL_PASSWORD"; '
            'mysql --user="$MYSQL_USER" --default-character-set=utf8mb4 -N --batch --raw -e "$Q" "$MYSQL_DATABASE"'
        )
        out = subprocess.run(
            ["docker", "exec", "-e", f"Q={statement}", container, "sh", "-c", script],
            capture_output=True,
            text=True,
        )
        if out.returncode != 0:
            raise Failure(
                (out.stderr.strip() or "a consulta ao MySQL falhou")
                + f" — statement: {statement[:300]}"
            )
        return [line.strip() for line in out.stdout.splitlines() if line.strip()]

    def in_clause(values):
        return "(" + ", ".join("'" + str(v).replace("'", "''") + "'" for v in values) + ")"

    # The children of each table.
    children = {}
    for row in run(
        "SELECT DISTINCT REFERENCED_TABLE_NAME, TABLE_NAME, COLUMN_NAME "
        "FROM information_schema.KEY_COLUMN_USAGE "
        "WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL;"
    ):
        parent, child, column = (row.split("\t") + ["", ""])[:3]
        children.setdefault(parent, []).append((child, column))

    ids = {}

    def remember(table, rows):
        known = ids.setdefault(table, [])
        for row in rows:
            if row not in known:
                known.append(row)

    for table, condition in DEMO_ROOTS:
        remember(table, run(f"SELECT id FROM `{table}` WHERE {condition};"))

    # The users of the demo staff, and their credentials and sessions.
    staff_users = run(
        "SELECT u.id FROM `User` u JOIN Staff s ON s.userId = u.id "
        "WHERE s.email LIKE '%@esmithodontologia.com.br';"
    )
    for table in ("BaAccount", "BaSession"):
        remember(table, run(f"SELECT id FROM `{table}` WHERE userId IN {in_clause(staff_users)};"))
    remember("User", staff_users)

    # The rows that point at them, at as many levels as needed.
    frontier = list(ids.keys())
    seen = set(frontier)
    while frontier:
        parent = frontier.pop()
        parents = ids.get(parent) or []
        if not parents:
            continue
        for child, column in children.get(parent, []):
            if child in ("User", "Hospital"):
                continue
            rows = run(
                f"SELECT id FROM `{child}` WHERE `{column}` IN {in_clause(parents)};"
            )
            before = len(ids.get(child) or [])
            remember(child, rows)
            if len(ids.get(child) or []) > before and child not in seen:
                seen.add(child)
                frontier.append(child)

    statements = ["SET FOREIGN_KEY_CHECKS=0;"]
    removed = {}
    for table, rows in ids.items():
        if not rows:
            continue
        statements.append(f"DELETE FROM `{table}` WHERE id IN {in_clause(rows)};")
        removed[table] = len(rows)
    statements.append("SET FOREIGN_KEY_CHECKS=1;")
    run("\n".join(statements))
    return removed


def create_temporary_admin(credential_file, hospital_id, container):
    """Creates an administrator for the run and returns (email, password, userId)."""
    with open(credential_file, encoding="utf-8") as handle:
        credential = json.load(handle)
    email = credential["email"]
    password = credential["password"]
    password_hash = credential["hash"]

    rows = mysql(f"SELECT id FROM User WHERE email = '{sql(email)}';", container).splitlines()
    user_id = rows[-1].strip() if rows else ""
    if not user_id:
        user_id = "demods" + short_hash(hospital_id)
        mysql(
            "INSERT INTO User (id, name, email, emailVerified, `emailVerifiedBa`, phone, role, "
            "`isActive`, `isHospitalAdmin`, hospitalId, password, `mustChangePassword`, "
            "createdAt, updatedAt) VALUES "
            f"('{user_id}', 'Administrador do Conjunto de Demonstração', '{sql(email)}', NULL, 1, "
            f"'11900000000', 'ADMIN', 1, 1, '{sql(hospital_id)}', '{sql(password_hash)}', 0, "
            "NOW(), NOW());",
            container,
        )
        mysql(
            "INSERT INTO BaAccount (id, accountId, providerId, userId, password, createdAt, updatedAt) "
            "VALUES "
            f"('bacred_{user_id}', '{user_id}', 'credential', '{user_id}', '{sql(password_hash)}', "
            "NOW(), NOW());",
            container,
        )
    return email, password, user_id


def remove_temporary_admin(user_id, container):
    """Removes the administrator the script created, and everything it left."""
    mysql(f"DELETE FROM BaSession WHERE userId = '{user_id}';", container)
    mysql(f"DELETE FROM BaAccount WHERE userId = '{user_id}';", container)
    mysql(f"DELETE FROM AuditLog WHERE userId = '{user_id}';", container)
    mysql(f"DELETE FROM User WHERE id = '{user_id}';", container)


# --------------------------------------------------------------------------

def main():
    parser = argparse.ArgumentParser(description="Fills a clinic with example data.")
    parser.add_argument(
        "--base", default=os.environ.get("DEMO_BASE_URL", "http://127.0.0.1:3100")
    )
    parser.add_argument("--email", default=os.environ.get("DEMO_ADMIN_EMAIL", ""))
    parser.add_argument("--password", default=os.environ.get("DEMO_ADMIN_PASSWORD", ""))
    parser.add_argument("--credential", default="", help="file with the temporary administrator")
    parser.add_argument("--hospital", default=os.environ.get("DEMO_HOSPITAL_ID", ""))
    parser.add_argument("--report", default="/tmp/demo-dataset.json")
    parser.add_argument("--container", default="dentalmedic-mysql-1")
    parser.add_argument("--force", action="store_true", help="apply even if the marker exists")
    parser.add_argument(
        "--clean",
        action="store_true",
        help="remove what a previous run created and stop",
    )
    parser.add_argument("--seed", type=int, default=20261207)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    report = {
        "date": datetime.datetime.now().isoformat(timespec="seconds"),
        "base": args.base,
        "seed": args.seed,
        "counts": {},
        "failures": [],
        "requests": 0,
        "hospital": None,
        "temporary_administrator": None,
    }

    client = Client(args.base)
    temporary = None

    try:
        # 1. The hospital --------------------------------------------------------
        if args.hospital:
            hospital_id = args.hospital
        else:
            rows = mysql(
                "SELECT id FROM Hospital WHERE slug = 'e-smith-odontologia' LIMIT 1;",
                args.container,
            ).splitlines()
            hospital_id = rows[-1].strip() if rows else ""
        report["hospital"] = hospital_id
        if not hospital_id:
            raise Failure(
                "não foi possível resolver a clínica (--hospital ou consulta ao MySQL)"
            )

        # 2. The cleaning, when it is what was asked for -----------------------
        if args.clean:
            removed = clean_demo_dataset(hospital_id, args.container)
            report["removed"] = dict(sorted(removed.items()))
            report["removed_total"] = sum(removed.values())
            write_report(args.report, report)
            print(
                f"conjunto de demonstração removido: {report['removed_total']} registo(s) "
                f"em {len(removed)} tabelas"
            )
            print(f"relatório: {args.report}")
            return 0

        # 3. The marker: the dataset must not be applied twice ------------------
        marker = mysql(
            "SELECT COUNT(*) FROM `Procedure` WHERE hospitalId = "
            f"'{sql(hospital_id)}' AND code = 'DEMO-CATALOG-0001';",
            args.container,
        ).splitlines()
        already = bool(marker and marker[-1].strip() != "0")
        if already and not args.force:
            report["skipped"] = (
                "o conjunto de dados já foi aplicado a esta clínica (use --force)"
            )
            write_report(args.report, report)
            print(report["skipped"])
            return 0

        # 4. The session --------------------------------------------------------
        if args.credential:
            email, password, user_id = create_temporary_admin(
                args.credential, hospital_id, args.container
            )
            temporary = user_id
            report["temporary_administrator"] = {"email": email, "removed": False}
        else:
            email, password = args.email, args.password
            if not email or not password:
                raise Failure("falta --email/--password ou --credential")
        client.login(email, password)
        print(f"sessão iniciada em {args.base}")

        # 5. The dataset --------------------------------------------------------
        dataset = Dataset(client, rng)
        for module in (
            module_settings,
            module_catalogue,
            module_staff,
            module_patients,
            module_appointments,
            module_clinical,
            module_billing,
            module_insurance,
            module_inventory,
            module_lab,
            module_crm,
            module_communication,
            module_hr,
            module_equipment,
            module_forms,
            module_video,
        ):
            name = module.__name__.replace("module_", "")
            before = sum(dataset.counts.values())
            try:
                module(dataset)
            except Failure as error:
                dataset.fail(name, str(error))
            except Exception as error:  # a module that breaks must not stop the rest
                dataset.fail(name, f"excepção: {error}")
            added = sum(dataset.counts.values()) - before
            print(f"  {name:16s} {added:4d} registo(s)")

        report["counts"] = dict(sorted(dataset.counts.items()))
        report["notes"] = dataset.notes
        report["failures"] = dataset.failures
        report["requests"] = client.count
        report["total"] = sum(dataset.counts.values())

    except Failure as error:
        report["failures"].append({"kind": "fatal", "detail": str(error)})
    finally:
        if temporary:
            try:
                remove_temporary_admin(temporary, args.container)
                report["temporary_administrator"]["removed"] = True
                print("administrador temporário removido")
            except Exception as error:
                report["failures"].append({"kind": "cleanup", "detail": str(error)})

    write_report(args.report, report)
    print()
    print(
        f"total: {report.get('total', 0)} registo(s) em {report.get('requests', 0)} pedidos"
    )
    if report["failures"]:
        print(f"falhas: {len(report['failures'])}")
        for failure in report["failures"][:20]:
            print(f"  - {failure['kind']}: {failure['detail']}")
    print(f"relatório: {args.report}")
    return 1 if report["failures"] else 0


def write_report(path, report):
    with open(path, "w", encoding="utf-8") as handle:
        json.dump(report, handle, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    sys.exit(main())
