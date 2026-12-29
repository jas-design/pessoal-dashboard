# Matriz de acessos do FABIO

Use o menor privilégio possível. Os valores de credenciais ficam no ambiente
local, no cofre do servidor ou no provedor de integração; nunca no Git.

| Sistema | Necessidade do Claude Code | Permissão recomendada | Limite |
|---|---|---|---|
| Git | ler código, criar commit e branch | escrita no repositório/branch do projeto | sem merge automático em `main` |
| Supabase | consultar catálogo, RPCs e candidatos | leitura; escrita apenas em revisão autorizada | nunca usar service role no browser |
| n8n | executar e consultar o workflow 14 | API key operacional limitada | não criar workflow novo |
| Microsoft Graph/OneDrive | ler documentos e metadados | somente leitura no drive/pasta FABIO | não mover, excluir ou sobrescrever |
| Hostinger | validar ambiente e fazer deploy aprovado | SSH por chave, usuário restrito | sem root e sem alteração direta não revisada |
| Produção oficial | conferir estado | leitura | publicação oficial exige aprovação explícita |

## Segredos esperados

Configure localmente a partir de `.env.example`. Nunca cole os valores no
prompt:

- Supabase: URL pública, chave anon e service role somente no servidor;
- n8n: URL e API key operacional;
- Microsoft Graph: tenant, client ID, client secret e drive ID;
- Hostinger: host, usuário, porta e caminho de deploy; prefira chave SSH.

## Checklist antes de conceder acesso

- [ ] `.env`, dumps e credenciais estão fora do Git.
- [ ] A chave do Claude não possui permissão de publicação oficial.
- [ ] OneDrive está restrito a leitura.
- [ ] Supabase mantém RLS ativa.
- [ ] n8n usa o workflow 14 existente.
- [ ] Hostinger possui backup e rollback definidos.
