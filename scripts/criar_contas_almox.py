# -*- coding: utf-8 -*-
"""
Cria as contas (login) dos almoxarifes no Supabase.

- Cada pessoa ganha uma senha provisória aleatória.
- A conta já nasce confirmada (não precisa clicar em e-mail).
- No primeiro acesso pelo Painel principal o sistema obriga a trocar a senha.
- Quem já tem conta é pulado (não muda a senha de ninguém).
- No fim grava o arquivo senhas_almoxarifes_AAAA-MM-DD.csv nesta pasta, com e-mail e senha,
  para você passar para cada um. Depois de entregar as senhas, APAGUE esse arquivo.

Os acessos aos sistemas já foram liberados no banco; este script só cria o login.

Como rodar (na pasta do script):
    python criar_contas_almox.py
"""
import csv
import json
import secrets
import string
import sys
import urllib.error
import urllib.request
from datetime import date

SUPABASE_URL = "https://eugefrjckrxisfpizkjb.supabase.co"
# Chave "service_role" do Supabase: Project Settings -> API Keys -> service_role (secret).
# NUNCA compartilhe essa chave nem coloque no site.
SERVICE_KEY = "XXXX"

EMAILS = [
    "allef.rodrigues@beq.com.br",
    "antonio.felipe@beq.com.br",
    "augusto.gamma@beq.com.br",
    "daniel.carvalho@beq.com.br",
    "daniel.conceicao@beq.com.br",
    "diogenes.anjos@beq.com.br",
    "erico.menezes@beq.com.br",
    "gustavo.araujo@beq.com.br",
    "hermeson.dias@beq.com.br",
    "igor.oliveira@beq.com.br",
    "jardeson.silva@beq.com.br",
    "jucileudo.amorim@beq.com.br",
    "leandro.santos@beq.com.br",
    "lucas.silveira@beq.com.br",
    "luciano.silveira@beq.com.br",
    "matheus.gabriel@beq.com.br",
    "maxwel.silva@beq.com.br",
    "petson.macedo@beq.com.br",
    "rafael.sousa@beq.com.br",
]


def senha_provisoria():
    # 8 caracteres fáceis de digitar (sem 0/O, 1/l/I)
    letras = "abcdefghjkmnpqrstuvwxyz"
    numeros = "23456789"
    s = [secrets.choice(letras.upper()), secrets.choice(numeros)]
    s += [secrets.choice(letras + numeros) for _ in range(6)]
    secrets.SystemRandom().shuffle(s)
    return "".join(s)


def chamar(metodo, caminho, corpo=None):
    req = urllib.request.Request(
        SUPABASE_URL + caminho,
        data=json.dumps(corpo).encode("utf-8") if corpo is not None else None,
        method=metodo,
        headers={
            "apikey": SERVICE_KEY,
            "Authorization": "Bearer " + SERVICE_KEY,
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode("utf-8") or "{}")
        except Exception:
            return e.code, {}


def emails_existentes():
    existentes = set()
    pagina = 1
    while True:
        st, dados = chamar("GET", "/auth/v1/admin/users?per_page=1000&page=" + str(pagina))
        if st != 200:
            print("Não consegui listar os usuários (erro " + str(st) + "): " + str(dados))
            print("Confira se a chave service_role foi colada certa na linha SERVICE_KEY.")
            sys.exit(1)
        users = dados.get("users", [])
        for u in users:
            if u.get("email"):
                existentes.add(u["email"].lower())
        if len(users) < 1000:
            break
        pagina += 1
    return existentes


def main():
    if SERVICE_KEY == "XXXX" or not SERVICE_KEY.strip():
        print("Preencha a chave service_role na linha SERVICE_KEY antes de rodar.")
        sys.exit(1)

    existentes = emails_existentes()
    criados, pulados, erros = [], [], []

    for email in EMAILS:
        email = email.strip().lower()
        if email in existentes:
            pulados.append(email)
            print("  já tem conta, pulei: " + email)
            continue
        senha = senha_provisoria()
        st, dados = chamar("POST", "/auth/v1/admin/users", {
            "email": email,
            "password": senha,
            "email_confirm": True,
            "user_metadata": {"senha_trocada": False},
        })
        if st in (200, 201):
            criados.append((email, senha))
            print("  conta criada: " + email)
        else:
            msg = dados.get("msg") or dados.get("message") or dados.get("error_description") or str(dados)
            erros.append((email, msg))
            print("  ERRO em " + email + ": " + msg)

    if criados:
        arq = "senhas_almoxarifes_" + date.today().isoformat() + ".csv"
        with open(arq, "w", newline="", encoding="utf-8-sig") as f:
            w = csv.writer(f, delimiter=";")
            w.writerow(["E-mail", "Senha provisória", "Link"])
            for email, senha in criados:
                w.writerow([email, senha, "https://ressuprimentov1.vercel.app/los.html"])
        print("\nSenhas gravadas em: " + arq + "  (apague o arquivo depois de entregar as senhas)")

    print("\nResumo: " + str(len(criados)) + " criadas, " + str(len(pulados)) + " já existiam, " + str(len(erros)) + " com erro.")


if __name__ == "__main__":
    main()
