# Guia de Deploy (Custo 0 €) — Totobola dos Amigos

Este guia cobre a colocação em produção da app **Totobola dos Amigos** usando exclusivamente planos gratuitos: **Neon** (PostgreSQL), **Vercel** (Next.js + PWA) e **cron-job.org** (agendamento HTTP).

---

## 1. Base de Dados — Neon (PostgreSQL Serverless)

1. Cria uma conta gratuita em [neon.tech](https://neon.tech) e cria um projeto (região recomendada: **AWS Europe `eu-central-1` (Frankfurt)** para menor latência em Portugal).
2. No painel do projeto Neon, copia a connection string **Pooled** (`-pooler` no hostname) no separador **Connection Details**:
   ```text
   postgresql://neondb_owner:...@ep-xxxx-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```
3. Localmente (ou num terminal com o código do repositório), cria um ficheiro `.env` com essa `DATABASE_URL` e aplica o schema + dados iniciais:
   ```bash
   cp .env.example .env
   # Edita o .env com a tua DATABASE_URL da Neon
   npm run db:migrate
   npm run db:seed
   ```
   *(Em alternativa ao `db:migrate`, podes usar `npm run db:push` para sincronizar o schema diretamente.)*
   O `db:seed` cria de forma idempotente:
   - Época ativa `2026/27`
   - Regras de pontuação (`1` ponto por `1/X/2`, `5` pontos por Resultado Exato e `+1` ponto de desfecho se falhar os golos exatos mas acertar no `1/X/2` aos 90')
   - As 12 ligas em `leagues_config` (com `por.2` já desativada por indisponibilidade na ESPN)

---

## 2. Hosting — Vercel (Plano Hobby Gratuito)

1. Faz push deste repositório para o GitHub (repositório privado ou público).
2. Gera os segredos aleatórios e o par de chaves **VAPID** (para notificações Web Push gratuitas) no terminal:
   ```bash
   # Segredo para assinar os cookies JWT de sessão:
   openssl rand -hex 32

   # Segredo para proteger /api/cron/*:
   openssl rand -hex 32

   # Par de chaves VAPID (Public Key + Private Key) para notificações Push:
   npm run push:generate-vapid
   ```
3. Em [vercel.com](https://vercel.com), importa o repositório GitHub (**Framework Preset: Next.js**).
4. Em **Settings → Environment Variables**, adiciona as variáveis obrigatórias (para Production e Preview):

| Variável | Descrição / Exemplo |
| :--- | :--- |
| `DATABASE_URL` | Connection string **pooled** da Neon (`?sslmode=require`) |
| `JWT_SECRET` | Primeiro valor gerado com `openssl rand -hex 32` |
| `INVITE_CODE` | Código secreto partilhado só com os teus 2 amigos (ex.: `TOTOBOLA-2026-TRIO`) |
| `ADMIN_EMAIL` | O teu email exato de registo (quem se registar com este email recebe `is_admin = true`) |
| `CRON_SECRET` | Segundo valor gerado com `openssl rand -hex 32` |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | `Public Key` gerada por `npm run push:generate-vapid` |
| `VAPID_PRIVATE_KEY` | `Private Key` gerada por `npm run push:generate-vapid` |
| `VAPID_SUBJECT` | Email de contacto em formato `mailto:` (ex.: `mailto:admin@exemplo.pt`) |

5. Clica em **Deploy**. No final, anota o domínio final da app (ex.: `https://totobola-amigos.vercel.app`).

---

## 3. Agendamento Automático — `cron-job.org` (Gratuito)

Cria uma conta gratuita em [cron-job.org](https://cron-job.org) e cria os **3 cron jobs** abaixo (**Timezone: `UTC`** em todos):

| Nome do Job | URL | Método | Expressão Cron (UTC) | Quando corre | Timeout recomendado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Totobola - Gerar Ligas** | `https://<O-TEU-DOMINIO>/api/cron/generate-weekend` | `GET` | `0 9 * * 3` | Quartas às `09:00 UTC` | `20s` |
| **Totobola - Gerar Europeias** | `https://<O-TEU-DOMINIO>/api/cron/generate-european` | `GET` | `0 9 * * 1` | Segundas às `09:00 UTC` | `20s` |
| **Totobola - Sync Resultados** | `https://<O-TEU-DOMINIO>/api/cron/sync-results` | `GET` | `*/15 * * * *` | A cada 15 minutos | `20s` |

### Configuração obrigatória em cada job no `cron-job.org`
- **Timezone:** `UTC`
- **Request Method:** `GET` (também aceita `POST`)
- **Advanced → Headers:**
  - Key: `Authorization`
  - Value: `Bearer <O-TEU-CRON_SECRET>`
- **Nota sobre resiliência:** Se a API da ESPN falhar temporariamente, os endpoints `/api/cron/*` registam o erro em `sync_logs` (ativando o banner amarelo na app para o Admin) mas devolvem **HTTP `200`** com `{ "ok": false, "warning": "espn_error" }` para impedir que o `cron-job.org` desative o agendamento automaticamente.

---

## 4. Verificação Pós-Deploy (`curl`)

Substitui `<DOMINIO>` e `<CRON_SECRET>` pelos teus valores reais:

```bash
# 1. Confirmar que as rotas cron rejeitam pedidos sem token (esperado: HTTP 401)
curl -i https://<DOMINIO>/api/cron/sync-results

# 2. Testar Smart Polling com token válido (esperado: HTTP 200, skipped=true se não houver jogos)
curl -s -H "Authorization: Bearer <CRON_SECRET>" \
  https://<DOMINIO>/api/cron/sync-results

# 3. Testar geração Europeias (esperado: HTTP 200; se não houver jogos europeus, reason="no_matches")
curl -s -H "Authorization: Bearer <CRON_SECRET>" \
  https://<DOMINIO>/api/cron/generate-european

# 4. Testar geração Fim de Semana (esperado: HTTP 200 e criação da Jornada 1 se existir janela elegível)
curl -s -H "Authorization: Bearer <CRON_SECRET>" \
  https://<DOMINIO>/api/cron/generate-weekend
```

### Criar a conta de Administrador
1. Abre `https://<DOMINIO>/register` no telemóvel.
2. Regista-te com o email exato definido em `ADMIN_EMAIL` e o `INVITE_CODE`.
3. Confirma que o separador **Admin** aparece na barra inferior e que podes gerar/sincronizar jornadas e ver o estado das 12 ligas.
4. Partilha o URL e o `INVITE_CODE` com os teus 2 amigos para criarem as respetivas contas.

---

## 5. Instalar como App no Telemóvel (PWA)

Envia estas instruções aos teus amigos para instalarem o **Totobola dos Amigos** no ecrã inicial (sem barra do browser e com aspeto de app nativa):

### iPhone (iOS 16.4+ — tem de ser no Safari e instalada no ecrã principal)
1. Abrir `https://<DOMINIO>` no **Safari** (não usar Chrome nem browser dentro do WhatsApp).
2. Tocar no botão **Partilhar** (quadrado com seta para cima na barra inferior).
3. Deslizar para baixo e escolher **Adicionar ao ecrã principal** (*Add to Home Screen*).
4. Confirmar o nome **Totobola** e tocar em **Adicionar**.
5. **Ativar notificações push:** Abrir a app **a partir do ícone no ecrã principal** (obrigatório no iOS), tocar no ícone de **sino** no topo direito, escolher **Ativar Notificações** e validar com **Enviar Teste**.

### Android (Google Chrome)
1. Abrir `https://<DOMINIO>` no **Google Chrome**.
2. Tocar no menu **⋮** no canto superior direito (ou no banner automático de instalação).
3. Escolher **Instalar aplicação** / **Adicionar ao ecrã principal**.
4. Confirmar **Instalar** — o ícone vermelho `1X2` fica disponível junto às restantes apps.
5. **Ativar notificações push:** Tocar no ícone de **sino** no topo direito da app, escolher **Ativar Notificações** e validar com **Enviar Teste**.
