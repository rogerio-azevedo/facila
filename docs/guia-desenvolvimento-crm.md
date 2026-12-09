# CRM do Facila: guia de desenvolvimento

**Estado:** proposta para revisão, sem implementação.  
**Produto:** CRM integrado ao ERP Facila, com funil comercial, acompanhamento de atividades, conversão em cliente e mapa de visitas.

## 1. Resultado esperado

O vendedor cadastra um prospect com o mínimo necessário, registra WhatsApp, ligações e visitas, mantém uma próxima ação e acompanha a negociação no funil. Ao ganhar, o Facila cria ou vincula o cliente no ERP se os dados mínimos estiverem prontos. O histórico fica no mesmo lugar. Do fechamento, o financeiro ou a operação consegue iniciar o fluxo correto sem digitar o cadastro novamente.

**São três estados distintos:** venda ganha, cadastro pronto para o fluxo escolhido e faturamento efetivado. Ganhar uma venda não deve emitir nota, gerar cobrança, baixar estoque, ativar contrato nem incluir o cliente no faturamento em lote.

### Referências para prototipar

| Referência | O que aproveitar |
| --- | --- |
| [Pipedrive: atividades](https://support.pipedrive.com/pt/article/activities) | Próxima ação visível no card e atividades vinculadas à negociação. |
| [RD Station: WhatsApp](https://www.rdstation.com/produtos/crm/vendas/vender-pelo-whatsapp/) | Acesso rápido à conversa com o cliente sem perder o contexto comercial. Não pressupõe captura automática no MVP. |
| [Agendor: mapa](https://ajuda.agendor.com.br/pt-BR/articles/5521499-como-funciona-o-mapa-de-clientes-no-aplicativo) | Ficha rápida no pino, visitas de hoje, histórico e navegação. |
| [Salesforce Maps](https://help.salesforce.com/s/articleView?id=sales.sales_core_salesforce_maps_lite_turn_on.htm&language=en_US&type=5) | Prospects e clientes no mesmo mapa, com seleção por carteira. |
| [HubSpot: ciclo de vida](https://knowledge.hubspot.com/records/use-lifecycle-stages) | Separar vínculo com a empresa e estado da negociação. Cliente ativo pode ter nova venda em aberto. |
| [Omie: cliente a partir do CRM](https://ajuda.omie.com.br/pt-BR/articles/1387891-cadastrando-um-novo-cliente-a-partir-de-uma-oportunidade-do-crm) e [Odoo: faturamento](https://www.odoo.com/documentation/19.0/applications/sales/sales/invoicing/invoicing_policy.html) | Reutilizar cadastro e passar a venda para os fluxos do ERP, sem confundir aceite comercial e faturamento. |

## 2. O que já existe e deve ser preservado

- O monorepo é pnpm/Turborepo. O backend vive em `apps/web`, no Next.js. Use Auth.js, Zod, DAL, Drizzle/PostgreSQL e as [convenções do repositório](../.agent/skills/project-conventions/SKILL.md), incluindo a orientação de UI Next/React. Não criar outro servidor. O app Expo do técnico não precisa mudar no MVP.
- [Clientes do ERP](../apps/web/src/server/db/schema/clients.ts) já exigem documento e têm unicidade por empresa e documento. O campo de faturamento em lote tem default verdadeiro: **a criação pelo CRM precisa definir explicitamente a opção como falsa**. Não alterar o default global nem preferências de cliente já existente.
- A [DAL de clientes](../apps/web/src/server/dal/clients.ts) já conhece o escopo da empresa e a consulta por contrato ativo. Contrato ativo é um filtro útil, mas não identifica toda a carteira ativa de venda avulsa.
- [Endereços](../apps/web/src/server/db/schema/addresses.ts) já armazenam latitude/longitude e distinguem endereço principal, cobrança e entrega. Hoje só aceitam empresa, cliente ou emissor como donos. Não cadastrar prospect como cliente só para plotá-lo.
- [Pedidos](../apps/web/src/server/db/schema/sales-orders.ts) já têm estado de rascunho. Contratos, OS, financeiro, emissor e NF-e/NFS-e continuam com seus próprios fluxos e regras. A existência de código no Git não confirma disponibilidade fiscal em produção.

## 3. Jornada e telas

**Funil:** Novo → Em contato → Qualificado → Proposta → Ganho ou Perdido. Um funil padrão por empresa no MVP; não exigir passagem por todas as etapas. Ganhar/perder tem comando explícito e confirmação, inclusive se a UI usar arrastar e soltar. Registrar ator, horário, estado anterior/novo e motivo da perda. Permitir reabrir perda com histórico. Não reabrir ganho no MVP: correções comerciais devem ser registradas sem desfazer cliente ou efeitos de módulos do ERP.

| Tela | Conteúdo e ações |
| --- | --- |
| `/crm` | Abas Funil, Lista e Mapa com filtros compartilhados: responsável, etapa, sem próxima ação e atividade atrasada. Card com prospect/cliente, valor estimado opcional e próxima ação. No celular, lista como alternativa acessível ao arraste. |
| Ficha comercial | Identidade do prospect ou do cliente vinculado, contatos, endereço de visita, oportunidades e histórico. Ações rápidas: ligar, abrir WhatsApp, registrar resultado e agendar visita. Não registrar mensagem como enviada só porque o WhatsApp abriu. |
| Detalhe da negociação | Etapa, responsável, valor estimado, previsão de fechamento, anotações e linha do tempo. Mostrar próxima atividade pendente por data e oferecer nova ação logo após concluir uma. |
| Fechamento | Revisar tipo de venda (produto, serviço avulso, recorrente ou misto), CPF/CNPJ e dados úteis ao destino. Mostrar cliente encontrado ou os campos que faltam. Não inventar dados fiscais ou trocar dados do cliente existente silenciosamente. |
| Pós-venda | Mostrar cliente vinculado, cadastro pendente ou erros recuperáveis. Disponibilizar atalhos para abrir os formulários de pedido, contrato ou OS com cliente previamente selecionado. Perfis sem permissão veem a situação, não executam a ação. |

No primeiro contato, solicitar só nome e responsável (por padrão o usuário atual); telefone/e-mail, contato, origem e endereço são opcionais. Separar notas comerciais de observações fiscais. Uma ficha pode ter várias oportunidades; contatos e atividades continuam disponíveis quando houver uma nova venda ou conversão.

### Situação ilustrativa

1. A vendedora cadastra **Empresa Exemplo**, sem CNPJ, com telefone e endereço de visita.
2. Abre WhatsApp, depois registra **Sem resposta** e agenda visita. No mapa, vê a visita e os clientes ativos próximos.
3. Após a visita, registra o combinado e marca a proposta como ganha. Sem documento, o card fica **Ganho · cadastro pendente**; continua no mapa como prospect até ter vínculo com o ERP.
4. Com o CNPJ, o Facila encontra um cliente já cadastrado naquela empresa, reutiliza o registro e mantém a linha do tempo. A vendedora abre **Criar pedido** e confirma no fluxo existente. A emissão fiscal só acontece no módulo competente.

## 4. Modelo proposto

O código abaixo é uma especificação de implementação, não uma migração executada. Use nomes e tipos finais alinhados ao repo. Siga sua convenção de um conjunto de arquivos por tabela: schema Drizzle, schema Zod, DAL e actions. Actions finas chamam casos de uso para operações de várias tabelas; não concentre a transação na interface.

| Entidade | Conteúdo e invariantes |
| --- | --- |
| `crm_accounts` | Ficha comercial com `companyId`, nome, responsável, origem, documento normalizado opcional, `clientId` opcional e arquivamento. Uma ficha por cliente ERP dentro da mesma empresa. Prospect não é uma linha incompleta em `clients`. A conversão mantém o ID comercial. |
| `crm_contacts` | Pessoas e canais vinculados à ficha; nome, telefone, e-mail e principal opcional. Não confundir contato comercial com e-mail de cobrança. |
| `crm_locations` | Locais de visita do prospect: endereço estruturado, coordenadas opcionais, status da localização e origem da posição. Um local principal no MVP; após conversão, endereço de visita permanece distinto de cobrança/entrega. |
| `crm_opportunities` | Ficha, responsável, etapa, tipo de venda, valor estimado decimal/nulo, previsão, status de fechamento, motivo da perda, `version` para concorrência e datas de transição. Uma ficha pode ter várias oportunidades. |
| `crm_activities` | Ficha e oportunidade opcional, responsável, tipo (ligação, WhatsApp, e-mail, visita, tarefa ou nota), estado (pendente/concluída/cancelada), prazo, conclusão, resultado e nota. Guardar instantes com fuso; exibir no fuso configurado para a operação. |
| `crm_events` | Histórico só de inclusão para etapas, fechamento, reatribuição e vínculo com ERP. Ator, data, IDs e metadados mínimos. Sem payload completo de conversa ou documento fiscal. |

**Padrões de dados:** derive `companyId` da sessão; confira todas as relações no lado servidor, preferindo chaves compostas com empresa quando couber. Normalize documento pelos validadores já usados no ERP, sem heurística baseada em nome/telefone para vincular cliente. A unicidade por documento admite prospect sem documento. Duplicidade potencial de prospect deve sugerir cadastro existente, não mesclar histórico automaticamente. Indexe o funil por empresa/etapa/responsável e tarefas por empresa/responsável/status/prazo. Índices de unicidade para vínculo de cliente e eventos idempotentes. Preserve histórico via arquivamento; retenção e eliminação seguem a política do produto.

**Integração de código:** rotas em `apps/web/src/app/crm/`, UI em `src/components/crm/`, regras puras em módulo de domínio conforme convenção, actions/schemas/DAL nos diretórios atuais. Selects em Server Components/DAL, interações em Client Components e mutações em Server Actions. Não colocar dados do ERP no Zustand. Reutilizar PageHeader/AppShell. Levar regras para `packages/shared` só quando houver consumidor compartilhado real. Se o fluxo de abrir WhatsApp ou ligar for externo, disparar apenas pela ação explícita do usuário.

## 5. Ganho, conversão e passagem ao ERP

**Estados propostos:** a oportunidade tem resultado comercial independente do vínculo da ficha. Uma venda ganha pode ficar `pending_registration` ou `linked`. O botão de ação do ERP considera também os requisitos do destino e as permissões. Um vínculo existente com o cliente não significa que o pedido, contrato ou OS tenha sido criado.

### Operação transacional

1. Verificar empresa, papel, oportunidade/ficha, versão e permissão para ganhar. Receber chave de idempotência por operação e validar os dados com Zod.
2. Na transação, proteger a oportunidade e ficha contra atualizações concorrentes. Repetição da mesma chave com a mesma intenção retorna o resultado anterior; a mesma chave com outra intenção deve falhar. Se já foi ganha por outra ação, retornar o estado atual sem recriar registros.
3. Se já existir cliente na ficha, conferir empresa e estado. Senão, com documento validado, buscar pelo documento normalizado dentro da empresa. Se encontrar cliente arquivado, mostrar pendência para revisão; não reativar automaticamente. Se os dados forem suficientes e não houver cliente, chamar a criação do ERP com a mesma transação, com lote explicitamente desabilitado. Usar a unicidade no banco como última defesa; tratar corrida pelo vencedor ou retentar a transação de forma limitada.
4. Se faltarem dados ou autorização de cadastro/vínculo, gravar **Ganho · cadastro pendente**, com motivo e ação de revisão para quem tem permissão. Isso é um resultado de negócio, não uma exceção. Não bloquear a venda por indisponibilidade do mapa ou por ausência de dado que pertence ao fluxo posterior.
5. Persistir estado, vínculo e evento de auditoria na mesma transação. Erro inesperado deve reverter todas as gravações daquela operação; mostrar mensagem recuperável e manter a informação confirmada anterior. Concluir cadastro depois deve usar o mesmo serviço e criar evento próprio. Se a ficha tiver outras oportunidades ganhas pendentes, reconciliar apenas a pendência de cadastro, sem alterar seus históricos ou gerar documentos.
6. Fora da transação, revalidar as telas necessárias. Não mandar mensagem, não chamar emissão fiscal, não notificar cliente e não executar geocodificação síncrona nessa action.

### Passagem ao módulo certo

| Venda | Atalho inicial | Limite |
| --- | --- | --- |
| Produto | **Criar pedido** com cliente pré-selecionado | Pedido em rascunho pelo fluxo existente, sem estoque ou NF-e no fechamento do CRM. |
| Serviço avulso | **Abrir OS** se houver execução; ou encaminhar para faturamento de serviço existente | OS só é criada após confirmação e permissão. NFS-e segue validações do emissor e do módulo fiscal. |
| Serviço recorrente | **Criar contrato** com cliente pré-selecionado | Sem ativação automática, sem agenda de cobrança nem inclusão em lote pelo CRM. |
| Mista | Oferecer os atalhos pertinentes | Não desmembrar valores automaticamente na V1. O operador confirma itens, condições e documentos em cada módulo. |

Na V1, só navegar com contexto/preenchimento inicial: GET ou renderização jamais cria documento. Validar no servidor `clientId` e origem ao abrir e ao confirmar. Se a próxima fase gravar vínculo com documento criado ou oferecer geração automática de rascunho, definir antes cardinalidade, unicidade e retentativa por oportunidade e tipo. Não passar valores estimados como condições financeiras aprovadas.

## 6. Mapa e uso em campo

- Usar o stack de mapa existente e o endereços e coordenadas já disponíveis para clientes; manter um local de visita de prospect separado dos endereços fiscais. Quando houver ambos, preferir o ponto de visita e indicar seu tipo. Não clonar toda a base de clientes para o CRM para exibi-la.
- Duas camadas independentes: **Prospects** (sem vínculo ERP) e **Clientes ativos**. Proposta para V1: cliente ativo = cadastro não arquivado, incluindo venda avulsa; **Com contrato ativo** fica como filtro próprio. Um cliente ativo com negócio aberto aparece uma vez no mapa, com marcador de negociação; diferenciar ficha comercial e cadastro ERP na consulta.
- Filtros V1: camada, responsável, visitas de hoje e etapa da oportunidade. Para cliente sem ficha ou responsável definido, mostrar opção **Sem responsável** conforme permissão. Selecionar o pino abre ficha com última visita, próxima ação e atalhos de contato, navegação e agendamento. Mostrar o mesmo universo autorizado na alternativa em lista.
- Consultar por área visível (bounds), com limite de resultados, recuperação controlada durante movimento e agrupamento de pinos. Não carregar a carteira completa no browser. Listar sem coordenadas com **Localização pendente** e permitir ajuste manual. Evitar buscar endereços novamente em cada renderização; falha de geocodificação não impede salvar. Não coletar localização contínua de vendedores nem guardar posição do dispositivo sem necessidade.
- Compartilhar com o provedor de mapa somente o endereço necessário à geocodificação. Não enviar CPF/CNPJ, telefone, nome da pessoa ou notas. Separar coordenada precisa de aproximada; quando a confiança for baixa, sugerir correção em vez de mostrar um pino como exato.
- Usar ícone/legenda além da cor, carregamento, estado vazio e fallback sem mapa. Roteirização com várias paradas, check-in geolocalizado e offline ficam fora do MVP.

## 7. Permissões, qualidade e operação

**Permissões propostas:** adicionar ações explícitas para ler CRM, gerenciar a própria carteira, gerenciar a equipe e marcar ganho. Na implantação piloto: admin da empresa lê e gerencia toda a carteira; membro administra registros que lhe foram atribuídos; técnico não recebe acesso ao CRM por padrão. Super admin só opera com o contexto de empresa permitido pelo padrão atual. Verificar separadamente a permissão existente de cadastro/vínculo e a de cada módulo de destino. Quando o vendedor não puder criar cliente, o financeiro resolve a pendência. Não presumir que a visibilidade do cliente no ERP concede visão de toda a carteira comercial.

**Privacidade e segurança:** tenant derivado da sessão em cada action e query; testar acesso cruzado também em detalhe, coleção/mapa e exportações futuras. Selecionar campos mínimos; sem cache compartilhado entre empresas. Não expor tokens, documentos, endereço completo ou conversa em métricas/logs. Sanitizar anotações, validar URLs de contato e limitar tamanho de entradas e consultas. Ações novas não afrouxam controles de fiscal, financeiro, estoque, OS e contratos.

**Observabilidade:** medir operações de ganho e falhas, tempo até cliente vinculado, conversão duplicada evitada, pendências e tempo para resolvê-las, uso de próxima ação e proporção de endereços sem ponto. Identificar operações por IDs técnicos necessários, nunca dados pessoais em logs. Acompanhar latência e quantidade de pinos retornados no mapa. Não definir metas ou SLAs sem uma base do piloto.

## 8. Plano de desenvolvimento e critérios de aceite

| Fase | Entrega | Saída da fase |
| --- | --- | --- |
| 0. Validação | Desenhar funil/ficha/ganho/mapa; alinhar perfis, regra de carteira ativa e destino prioritário. Revisar ações atuais do ERP que serão reaproveitadas. | Fluxo aprovado com dois exemplos reais anonimizados e um caso com cadastro incompleto. |
| 1. Base isolada | Migração aditiva, flag por empresa desligada por padrão, permissões, ficha, contatos, oportunidades, atividades e auditoria. | Empresas fora do piloto mantêm menu, consultas, faturamento e fluxo existentes. Funil e próxima ação funcionam com dados fictícios. |
| 2. Fechamento | Ganho idempotente, cliente criado/vinculado ou pendência explícita, atalhos com cliente já preenchido. | Não há duplicata sob concorrência. Nenhum estoque, recebível, nota ou lote é afetado ao marcar ganho. |
| 3. Mapa | Camadas, filtros, ficha rápida, visita e navegação, lista sem coordenadas. | Filtros e autorização batem entre mapa e lista; funciona em celular e com mapa indisponível. |
| 4. Piloto | Completar homologação, usar com uma empresa habilitada e observar métricas. | Operação demonstra prospect → atividade → ganho → pedido/contrato/OS sem redigitação. Registrar feedback antes de ampliar. |

**Testes mínimos antes de abrir o piloto:**

| Cenário | Resultado esperado |
| --- | --- |
| Prospect criado sem CPF/CNPJ | Aparece no funil, pode avançar e receber atividade. ERP não ganha um cliente incompleto. |
| Liga, abre WhatsApp, conclui visita | Linha do tempo distingue atalho aberto de contato registrado; agenda e próxima ação atualizam. |
| Ganha sem documento e completa depois | Venda preservada, pendência acionável, vínculo feito uma vez e evento registrado. |
| Ganha com CPF/CNPJ que já existe | Mesmo cliente reaproveitado; financeiro, endereços fiscais e lote do cliente existente ficam intactos. |
| Ganho novo + duplo clique ou dois vendedores em paralelo | Um cliente e um fechamento efetivo, sem duplicar eventos nem documentos. |
| Ganha com cliente fiscalmente incompleto para o destino | Cliente pode estar vinculado; fluxo de faturamento ainda exige os dados que faltam. |
| Falha durante a transação ou queda após resposta | Rollback limpo para erro antes do commit; retry da mesma operação retorna o estado persistido. |
| Cliente arquivado ou documento de outra empresa | Arquivado vai para revisão; outra empresa nunca é usada para deduplicar ou vincular. |
| Perde e depois reabre | Motivo e histórico ficam registrados; nenhum cliente ou pedido é criado. |
| Usuário sem escopo consulta uma ficha, altera estado ou busca pinos | Sem dados de outra empresa ou carteira. Bloqueio no servidor mesmo com URL direta. |
| Mapa sem coordenadas ou geocodificador indisponível | Registro ainda aparece na lista; venda e agenda continuam funcionando. |
| Abre pedido/contrato/OS e sai sem confirmar | Nada é criado. Novo cliente via CRM continua com lote desabilitado. |
| Flag desligada e regressão do ERP | Rota/ações CRM inacessíveis; clientes, lote, notas, contratos e OS atuais seguem iguais. |

**Estratégia de teste:** regras puras para estágios/próxima ação; integração em PostgreSQL descartável para constraints, conservação do histórico e concorrência; UI de ponta a ponta com dados sintéticos, dois tenants, perfis distintos e mobile; mocks para geocodificação. Rodar lint, typecheck, suíte e build conforme scripts do repositório. Não enviar WhatsApp real nem mexer em produção durante a homologação.

**Rollout e volta:** garantir que a migração aditiva funciona sobre uma cópia de homologação sem dados pessoais. Ativar para uma empresa só após passar os testes. Se houver regressão, desligar a flag no servidor (não só esconder item de menu); preservar registros e auditoria, sem apagar tabelas, clientes ou documentos e sem desfazer uma venda. Depois de corrigir, reativar e reconciliar pendências visíveis. Desligar CRM não deve impedir o ERP de operar com clientes já vinculados.

### Decisões para revisão antes de codificar

1. Aprovar a definição de cliente ativo e quem vê carteiras sem responsável.
2. Confirmar qual primeiro destino deve ser demonstrado no piloto: pedido, contrato ou OS. Implementar esse primeiro sem bloquear os demais atalhos simples.
3. Confirmar o mínimo fiscal por destino com as validações existentes e quem resolve a pendência. Não duplicar regras fiscais no funil.
4. Definir se membros podem criar/vincular cliente ou se o ganho por membro sempre gera revisão quando não existe vínculo.
5. Escolher o que fica para depois: automações e WhatsApp bidirecional, funis configuráveis, dashboards de previsão, roteirização, check-in, app comercial e offline. Nenhum é pré-requisito do piloto.
