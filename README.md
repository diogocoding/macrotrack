# MacroTrack

Aplicação web instalável para registrar refeições e acompanhar calorias e macronutrientes.

## Stack

- React, TypeScript e Vite.
- Supabase Auth e PostgreSQL para contas e dados na nuvem.
- IndexedDB para persistência local e uso offline.
- Vite PWA para instalação no dispositivo.

## Configuração do Supabase

1. Crie um projeto no Supabase.
2. Abra o SQL Editor e execute o conteúdo de `supabase/migrations/202611300001_initial_schema.sql`.
3. Em Project Settings > API, copie a Project URL e a chave anon/publishable.
4. Configure `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas variáveis da Vercel para Production, Preview e Development.
5. Nunca exponha a chave `service_role` no frontend. A tabela usa Row Level Security para restringir cada conta aos próprios registros.

## Registro por áudio e foto sem API paga

O MacroTrack não depende da API paga da OpenAI para registrar refeições.

- **Áudio:** usa o reconhecimento de voz disponibilizado pelo navegador, quando compatível. O texto reconhecido preenche o campo de alimento. Confira a transcrição, informe a quantidade e revise os macros. O reconhecimento de voz pode depender de serviços do próprio navegador e de conexão com a internet, não é garantido em todos os dispositivos.
- **Foto:** permite selecionar uma imagem como referência visual. O aplicativo não faz identificação automática dos alimentos nem estima macros a partir da foto.
- **Pesquisa:** consulta a base TACO para calcular os valores nutricionais conforme a quantidade em gramas.
- **Meus alimentos:** permite cadastrar alimentos e seus valores por 100 g para reutilizá-los posteriormente.
- **Digitação:** permite informar ou ajustar manualmente calorias, proteínas, carboidratos e gorduras.

Os valores calculados pela TACO e pela biblioteca pessoal são referências. Confira o alimento, o preparo e a quantidade antes de salvar.

## Armazenamento e sincronização

- IndexedDB mantém uma cópia local do diário para acesso offline.
- Supabase PostgreSQL sincroniza os registros entre dispositivos quando a conta está conectada.
- A sincronização usa autenticação e políticas RLS.
- Exclusões na nuvem são explícitas. Uma sincronização comum não deve apagar todos os registros remotos.
- Para proteção contra perda, mantenha backups externos regulares.

## Estado de implementação

O aplicativo inclui diário alimentar, metas personalizadas, pesquisa na base TACO, biblioteca de alimentos próprios, registro manual, reconhecimento de voz compatível com navegador, seleção de fotos como referência, autenticação Supabase e persistência local com IndexedDB.

## Executar localmente

Requisitos: Node.js 20 ou superior.

```bash
npm install
npm run dev
```

Os dados nutricionais são referências para registro alimentar e não substituem orientação nutricional individualizada.


## Integração com Hevy

A sincronização pessoal usa a API oficial do Hevy, disponível para contas Hevy Pro. A chave é usada exclusivamente em uma função de servidor Vercel e nunca deve ser adicionada ao frontend, ao GitHub ou enviada pelo chat.

Configure no ambiente Production da Vercel:

- `HEVY_API_KEY`: chave pessoal gerada em https://hevy.com/settings?developer.
- `HEVY_ALLOWED_EMAIL`: endereço exato usado para entrar no MacroTrack. A função compara esse endereço com o usuário autenticado no Supabase e restringe a chave pessoal a essa conta.

A função `/api/hevy/sync` importa os treinos concluídos, registra o ID externo para evitar duplicações e grava os dados respeitando as políticas RLS do Supabase. A importação atual consulta até 100 treinos por execução. A API do Hevy é experimental e pode mudar.

Não compartilhe a chave pessoal. Para transformar o MacroTrack em um produto para múltiplos usuários, substitua essa chave pessoal por uma aplicação OAuth aprovada pelo Hevy.
