# 🎓 Study Journey — plano de estudos (Vercel + Supabase)

App para montar calendário de estudos (Inglês, Música, Concurso, Escola, Faculdade ou o que você quiser),
estudar sozinho ou em equipe, pontuar e competir. Substitui o app Streamlit.

**Como funciona:** site estático (HTML/JS, sem build) em `public/`, duas funções serverless em `api/`,
banco e login no Supabase. O mesmo código roda de 2 jeitos:

| Modo | Quando | Dados |
|---|---|---|
| **Local** | Supabase não configurado | só no navegador (equipes/rankings de demonstração) |
| **Nuvem** | variáveis do Supabase configuradas no Vercel | conta, sincroniza entre aparelhos, equipes reais |

## Estrutura
```
public/            site (index.html, css/, js/, ícones, PWA)
  js/engine.js     motor que distribui o calendário
  js/store-local.js / store-cloud.js   camada de dados
api/config.js      entrega as chaves PÚBLICAS ao navegador
api/duolingo.js    sincronização com o Duolingo (usuário ou agendador)
lib/duolingo.js    regras da sincronização
supabase/schema.sql   tabelas, segurança (RLS), equipes e rankings
scripts/importar_excel.py   traz os dados do app antigo
.github/workflows/duolingo-sync.yml   agendador (2x/dia)
```

## 0) Testar agora, sem nada configurado (modo local)
```
cd public
python -m http.server 8000
```
Abra http://localhost:8000 → digite seu nome → monte o plano.

## 1) Supabase (banco + login)
1. supabase.com → **New project** (guarde a senha do banco).
2. **SQL Editor → New query** → cole o conteúdo de `supabase/schema.sql` → **Run**. Deve terminar sem erro.
3. **Authentication → Sign In / Providers → Email**: para começar, desligue **Confirm email** (se ligado, o app avisa para confirmar pelo e-mail).
4. **Project Settings → API** (ou *API Keys*): anote
   - **Project URL**
   - chave pública (**anon** / **publishable**)
   - chave secreta (**service_role** / **secret**) — *só no Vercel e no seu computador, nunca no GitHub*.

## 2) GitHub
Crie um repositório novo e envie **todo o conteúdo desta pasta** (mantendo as pastas `public`, `api`, `lib`, `supabase`, `scripts`, `.github`, e os arquivos `package.json` e `vercel.json`).
Não envie arquivos `.env`.

## 3) Vercel
1. vercel.com → **Add New → Project** → importe o repositório.
2. **Framework Preset: Other**. Deixe Build/Output como estão (o `vercel.json` já aponta `public`).
3. Em **Environment Variables** cadastre:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | Project URL |
| `SUPABASE_ANON_KEY` | chave pública (anon/publishable) |
| `SUPABASE_SERVICE_ROLE_KEY` | chave secreta (service_role) |
| `CRON_SECRET` | uma senha longa e aleatória, inventada por você |

4. **Deploy**. Abra a URL (ex.: `https://study-journey-xxx.vercel.app`).
5. Volte ao Supabase → **Authentication → URL Configuration** → **Site URL** = sua URL do Vercel (necessário para links de confirmação e "esqueci a senha").
6. Se mudar variáveis depois, faça **Redeploy**.

Teste: crie sua conta → monte o plano → marque uma tarefa → entre pelo celular com o mesmo e-mail: os dados devem aparecer.

## 4) Duolingo automático (2x por dia)
O plano gratuito do Vercel só agenda 1 vez por dia e em horário impreciso, então o agendador é o **GitHub Actions**:
1. Repositório → **Settings → Secrets and variables → Actions → New repository secret**:
   - `APP_URL` = URL do app, **sem barra no final**
   - `CRON_SECRET` = o **mesmo** valor cadastrado no Vercel
2. O arquivo `.github/workflows/duolingo-sync.yml` roda às 19:30 e 23:30 (Brasília). Teste em **Actions → Duolingo Sync → Run workflow**.
3. No app: **Ajustes → Duolingo** → seu @usuario (perfil precisa ser **público**) → ligue a chave. O botão **Sincronizar agora** testa na hora.

Regra (igual à do app antigo): ao detectar sequência ou XP maiores que o último registro, marca a tarefa "Duolingo" pendente **mais antiga com data até hoje**. Se só houver tarefa futura, não marca (use o atalho no app). A detecção é uma inferência sobre um endpoint **não oficial** — pode parar de funcionar.

## 5) Trazer os dados do app antigo (opcional)
```
pip install openpyxl requests
export SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...
python scripts/importar_excel.py --xlsx estudo_ingles_dados.xlsx --usuario Admin --email SEU@EMAIL --dry-run
python scripts/importar_excel.py --xlsx estudo_ingles_dados.xlsx --usuario Admin --email SEU@EMAIL
```
Crie a conta no app antes. Importa tarefas, conclusões, horários livres, materiais e o usuário do Duolingo. Senhas antigas não são migradas (login novo por e-mail/senha).

## 6) Instalar no celular (PWA)
Android/Chrome: menu ⋮ → **Instalar app**. iPhone/Safari: Compartilhar → **Adicionar à Tela de Início**.

## Segurança e limites
- Regras de acesso ficam no banco (RLS): cada pessoa só altera os próprios dados; equipe só é vista por membros.
- Rankings mostram **nome, avatar e XP** de todos os usuários (é o que permite competir). Oriente o uso de apelidos.
- A chave `service_role` só existe no servidor (Vercel) e no script de importação.
- O app carrega a biblioteca do Supabase via CDN (esm.sh). Para não depender dela, instale `@supabase/supabase-js` e publique uma cópia local.
- Plano Hobby do Vercel é para uso pessoal/não comercial.
