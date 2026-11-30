# MacroTrack

Aplicação web instalável para registrar refeições e acompanhar calorias e macronutrientes.

## Stack

- React, TypeScript e Vite
- Supabase Auth e PostgreSQL para contas e dados na nuvem
- IndexedDB para persistência local e uso offline
- Vite PWA para instalação no dispositivo

## Configuração do Supabase

1. Crie um projeto no Supabase.
2. Abra o SQL Editor e execute o conteúdo de `supabase/migrations/202611300001_initial_schema.sql`.
3. Em Project Settings > API, copie a Project URL e a chave anon/publishable.
4. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas variáveis de ambiente da Vercel para Production, Preview e Development.
5. Nunca exponha a chave `service_role` no frontend. A tabela usa Row Level Security para restringir cada conta aos próprios registros.

## Armazenamento e sincronização

- IndexedDB mantém uma cópia local do diário para acesso offline.
- Supabase PostgreSQL será o armazenamento principal sincronizado entre dispositivos.
- A sincronização deve usar autenticação e políticas RLS.
- Exclusões na nuvem devem ser explícitas. Nunca substituir o diário remoto inteiro durante uma sincronização comum.
- Para proteção contra perda, mantenha backups externos regulares. O plano Free não inclui backups automáticos diários; os planos Pro, Team e Enterprise incluem backups diários conforme a retenção do plano.

## Estado de implementação

A interface inicial e a persistência local com IndexedDB estão no repositório. A estrutura inicial do Supabase, o cliente e os serviços de acesso aos registros foram adicionados. A integração só poderá ser ativada depois de criar o projeto Supabase, executar a migração SQL e configurar as variáveis na Vercel. A autenticação e a sincronização completa na interface ainda precisam ser concluídas e validadas.

## Executar localmente

Requisitos: Node.js 20 ou superior.

```bash
npm install
npm run dev
```

Os dados nutricionais de exemplo são demonstrativos e não devem ser usados como orientação alimentar.
