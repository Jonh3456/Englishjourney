#!/usr/bin/env python3
"""
Importa os dados do app antigo (estudo_ingles_dados.xlsx) para o Study Journey (Supabase).

Pré-requisitos:
  1) a conta já existe (crie pelo app, com o e-mail que você vai usar);
  2) pip install openpyxl requests
  3) variáveis de ambiente (NUNCA suba a service role para o GitHub):
       SUPABASE_URL=https://SEU-PROJETO.supabase.co
       SUPABASE_SERVICE_ROLE_KEY=...

Uso:
  python importar_excel.py --xlsx estudo_ingles_dados.xlsx --usuario Admin --email voce@email.com --dry-run
  python importar_excel.py --xlsx estudo_ingles_dados.xlsx --usuario Admin --email voce@email.com
  (use --replace para apagar as sessões que já existem na conta antes de importar)
"""
import argparse, json, os, sys, datetime as dt

import openpyxl

DIAS = {"segunda": 0, "terça": 1, "terca": 1, "quarta": 2, "quinta": 3, "sexta": 4, "sábado": 5, "sabado": 5, "domingo": 6}
PERIODOS = [("1w", 7), ("1m", 31), ("2m", 62), ("3m", 93), ("4m", 124), ("5m", 155), ("6m", 186), ("7m", 217), ("8m", 248), ("1y", 366), ("2y", 731)]


def hhmm(v):
    if v is None or v == "":
        return "09:00"
    if isinstance(v, (dt.time, dt.datetime)):
        return v.strftime("%H:%M")
    h, _, m = str(v).strip().partition(":")
    return f"{int(h):02d}:{int(m or 0):02d}"


def to_date(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, dt.date):
        return v
    return dt.date.fromisoformat(str(v).strip()[:10])


def truthy(v):
    return v is True or str(v).strip().lower() in ("true", "1", "sim", "yes", "verdadeiro")


def rows(ws):
    data = list(ws.iter_rows(values_only=True))
    head = [str(h) for h in data[0]]
    return [dict(zip(head, r)) for r in data[1:] if any(c is not None for c in r)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--xlsx", required=True)
    ap.add_argument("--usuario", required=True, help="nome na aba Usuarios (ex.: Admin)")
    ap.add_argument("--email", required=True, help="e-mail da conta no Study Journey")
    ap.add_argument("--replace", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()

    wb = openpyxl.load_workbook(a.xlsx, data_only=True)
    users = rows(wb["Usuarios"])
    u = next((x for x in users if str(x["Usuario"]).strip().lower() == a.usuario.strip().lower()), None)
    if not u:
        sys.exit(f"Usuário '{a.usuario}' não encontrado. Disponíveis: {[x['Usuario'] for x in users]}")
    acts = [r for r in rows(wb["Atividades"]) if str(r["Usuario"]).strip().lower() == a.usuario.strip().lower()]

    # --- configurações do plano ---
    avail = {str(i): [] for i in range(7)}
    for s in json.loads(u.get("DisponibilidadeJSON") or "[]"):
        d = DIAS.get(str(s["Dia"]).strip().lower())
        if d is not None:
            avail[str(d)].append({"start": hhmm(s["Horario"]), "min": int(s["Minutos"])})
    for d in avail:
        avail[d].sort(key=lambda x: x["start"])
    materials = [{"name": m["nome"], "min": int(m["minutos"]), "type": "ingles", "on": True, "custom": False}
                 for m in json.loads(u.get("MateriaisJSON") or "[]")]
    dates = sorted(to_date(r["Data"]) for r in acts)
    start = dates[0] if dates else dt.date.today()
    span = (dates[-1] - dates[0]).days + 1 if dates else 186
    period = next((pid for pid, d in PERIODOS if d >= span), "2y")
    settings = {"theme": "a", "types": ["ingles"], "materials": materials, "period": period, "avail": avail,
                "fixed": [], "startDate": start.isoformat()}

    # --- sessões ---
    sessions = []
    for r in acts:
        tarefa, modal = str(r.get("Tarefa") or "").strip(), str(r.get("Modalidade") or "").strip()
        name = tarefa if (not modal or modal.lower() in tarefa.lower()) else f"{modal} – {tarefa}"
        done = truthy(r.get("Concluido"))
        done_at = None
        if done and r.get("DataConclusao"):
            try:
                done_at = dt.datetime.fromisoformat(str(r["DataConclusao"]).replace(" ", "T")).isoformat()
            except ValueError:
                pass
        sessions.append({"date": to_date(r["Data"]).isoformat(), "start_time": hhmm(r.get("Horario")),
                         "minutes": int(r.get("MinutosPlanejados") or r.get("MinutosExecutados") or 30),
                         "name": name, "type": "ingles", "fixed": False, "custom": False, "done": done, "done_at": done_at})

    duo_user = (u.get("DuolingoUsername") or "").strip().lstrip("@") or None
    print(f"Usuário: {u['Usuario']} | sessões: {len(sessions)} (concluídas: {sum(s['done'] for s in sessions)}) | "
          f"materiais: {len(materials)} | horários livres/sem: {sum(len(v) for v in avail.values())} | período: {period} | Duolingo: {duo_user}")
    if a.dry_run:
        print("Dry-run: nada foi enviado.")
        return

    import requests
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        sys.exit("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.")
    url = url.rstrip("/")
    H = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}

    uid = None
    for page in range(1, 20):
        r = requests.get(f"{url}/auth/v1/admin/users", headers=H, params={"page": page, "per_page": 200}, timeout=30)
        r.raise_for_status()
        lst = r.json().get("users", [])
        uid = next((x["id"] for x in lst if (x.get("email") or "").lower() == a.email.lower()), None)
        if uid or len(lst) < 200:
            break
    if not uid:
        sys.exit(f"Conta {a.email} não encontrada. Crie a conta no app primeiro.")

    existing = requests.get(f"{url}/rest/v1/sessions", headers={**H, "Prefer": "count=exact"},
                            params={"select": "id", "user_id": f"eq.{uid}", "limit": 1}, timeout=30)
    n_exist = int(existing.headers.get("content-range", "*/0").split("/")[-1] or 0)
    if n_exist and not a.replace:
        sys.exit(f"A conta já tem {n_exist} sessões. Use --replace para substituir.")
    if n_exist:
        requests.delete(f"{url}/rest/v1/sessions", headers=H, params={"user_id": f"eq.{uid}"}, timeout=60).raise_for_status()

    patch = {"settings": settings, "onboarded": True, "duo_user": duo_user, "duo_enabled": bool(duo_user and truthy(u.get("DuolingoAutoSync")))}
    requests.patch(f"{url}/rest/v1/profiles", headers=H, params={"id": f"eq.{uid}"}, json=patch, timeout=30).raise_for_status()
    for i in range(0, len(sessions), 500):
        chunk = [{**s, "user_id": uid} for s in sessions[i:i + 500]]
        requests.post(f"{url}/rest/v1/sessions", headers={**H, "Prefer": "return=minimal"}, json=chunk, timeout=60).raise_for_status()
    print("Importação concluída. Abra o app e entre com", a.email)


if __name__ == "__main__":
    main()
