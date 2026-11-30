# MacroTrack

Aplicação web para registrar refeições e acompanhar calorias e macronutrientes.

## Stack inicial

- React
- TypeScript
- Vite
- CSS responsivo

## Funcionalidades da interface

- Dashboard diário com calorias e macronutrientes.
- Diário alimentar dividido por refeições.
- Modal para adicionar alimentos manualmente, por pesquisa, áudio ou foto.
- Preferência entre confirmação antes de salvar e registro automático.
- Alternância entre tema escuro e claro.
- Layout adaptável para desktop e dispositivos móveis.

## Executar localmente

Requisitos: Node.js 20 ou superior.

```bash
npm install
npm run dev
```

Abra o endereço informado pelo Vite no navegador.

## Estado atual

Este commit contém o frontend inicial e dados demonstrativos. A integração com autenticação, Supabase, bases nutricionais TACO/USDA, transcrição de áudio e análise de imagens ainda precisa ser implementada. Os valores nutricionais de exemplo não devem ser usados como orientação alimentar.

## Próximas etapas sugeridas

1. Configurar projeto Supabase e autenticação.
2. Modelar usuários, alimentos, refeições e metas.
3. Integrar uma fonte nutricional confiável.
4. Implementar APIs seguras para interpretação de texto, áudio e imagens.
5. Adicionar testes e validação dos cálculos.
