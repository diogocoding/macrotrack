# Lembretes de proteína por push

A interface exibe o consumo e o quanto falta para a meta. Os avisos push exigem a migration, a publicação da Edge Function e a configuração das chaves VAPID.

## 1. Aplicar a migration

No SQL Editor do projeto Supabase, execute o conteúdo de:

`supabase/migrations/202612010004_protein_push_notifications.sql`

Ela cria as assinaturas dos dispositivos, políticas de acesso, registro contra duplicidade e a função que calcula o consumo do dia no fuso de cada dispositivo.

## 2. Gerar as chaves VAPID

Em um terminal com Node.js, execute:

```bash
npx web-push generate-vapid-keys
```

Guarde a chave pública e a privada. Não publique a chave privada e não a coloque no frontend.

## 3. Configurar os segredos da Edge Function

No Supabase Dashboard, abra Edge Functions, Secrets, e cadastre:

- `VAPID_PUBLIC_KEY`: chave pública gerada.
- `VAPID_PRIVATE_KEY`: chave privada gerada.
- `VAPID_SUBJECT`: um contato válido, por exemplo `mailto:seu-email@dominio.com`.
- `CRON_SECRET`: segredo aleatório forte, por exemplo gerado com `openssl rand -hex 32`.

A função também usa automaticamente `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`, disponibilizados pelo ambiente Supabase.

## 4. Publicar a Edge Function

Com Supabase CLI autenticado, execute:

```bash
supabase functions deploy send-protein-reminders --project-ref isziqgiakpzmrznoagda
```

A configuração `supabase/config.toml` desativa a validação JWT padrão somente para esta função. Ela valida um segredo próprio no cabeçalho `x-cron-secret`.

## 5. Configurar a chave pública no frontend

No projeto Vercel, adicione a variável de ambiente:

- Nome: `VITE_VAPID_PUBLIC_KEY`
- Valor: a chave pública VAPID.

Aplique em Production e faça um novo deploy. A chave pública pode ficar no frontend. A privada nunca deve ser colocada na Vercel como variável `VITE_*`.

## 6. Agendar os envios no Supabase

Depois de publicar a função e cadastrar os segredos, execute no SQL Editor, substituindo `COLE_SEU_CRON_SECRET` pelo mesmo valor configurado em `CRON_SECRET`:

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select vault.create_secret(
  'https://isziqgiakpzmrznoagda.supabase.co/functions/v1/send-protein-reminders',
  'macrotrack_edge_function_url'
);

select vault.create_secret(
  'COLE_SEU_CRON_SECRET',
  'macrotrack_cron_secret'
);

select cron.schedule(
  'macrotrack-protein-reminders',
  '0 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'macrotrack_edge_function_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'macrotrack_cron_secret')
    ),
    body := '{}'::jsonb
  );
  $$
);
```

O agendamento verifica o horário local de cada dispositivo a cada hora. A função só envia nos horários 12h, 16h e 20h e somente quando ainda falta proteína para a meta. O registro de envios impede duplicações para o mesmo horário.

## 7. Ativar no aplicativo

Depois que o deploy com `VITE_VAPID_PUBLIC_KEY` estiver pronto e a migration estiver aplicada, entre na conta MacroTrack e pressione **Ativar notificações**. Autorize as notificações no navegador ou Android.

Observações:
- Push exige HTTPS e suporte a Push API e Service Worker.
- A permissão do navegador precisa estar ativa.
- O envio programado depende da Edge Function e do cron do Supabase.
- A contagem dos lembretes usa registros sincronizados em `food_entries`, considerando `consumed_at` ou, para registros antigos sem essa informação, `created_at`, da mesma forma que o diário recupera esses registros. Registros ainda não sincronizados no dispositivo não entram no cálculo do servidor.
- Os horários seguem o fuso horário registrado pelo dispositivo.
