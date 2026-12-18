# Guia de engenharia do iDoc

## Mandato e estado do projeto

O iDoc demonstra como detectar e censurar dados sensíveis em PDF, PNG, JPEG, WebP, XLS, XLSX e DOCX. O processamento ocorre no navegador, inclusive no celular. O projeto representa uma fração da experiência de Carlito Murta com a Daylight Transport na Lean Tech. Use código original e exemplos sintéticos. Nunca importe documentos, código interno ou informações de clientes dessas empresas.

Este guia registra o contrato do produto e os critérios de entrega. Mantenha o [README](./README.md) fiel ao comportamento executável. Separe validações locais, integração em prévia e produção.

## Mapa da implementação

- Use a versão de pnpm fixada em `package.json` e instale com `pnpm install --frozen-lockfile`. `pnpm dev` inicia os dois apps. Para validar mudanças execute `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm build:storybook` e `pnpm e2e`. Pare os servidores de desenvolvimento antes do Playwright. Use `IDOC_CHROME=1` quando houver Google Chrome instalado.
- Em `apps/web/app`, `page.tsx` organiza a navegação e o tema, `copy.ts` mantém os pares inglês e português e `editor.tsx` controla a seleção, o cancelamento e o resultado. Componentes compartilhados ficam em `packages/ui/src`. Rode `pnpm storybook` para revisar as histórias.
- Em `apps/web/lib`, `job.ts` é a entrada dos adaptadores. `visual.ts` renderiza PDFs e processa pixels. `office.ts` edita partes OOXML e `xls.ts` preserva registros BIFF8 suportados em contêiner CFB. `apps/web/assets.mjs` prepara os recursos estáticos de OCR e PDF. Mantenha esses recursos gerados fora do controle de versão.
- Em `packages/rules`, altere o [catálogo](./packages/rules/README.md), o detector e seus testes juntos. O índice de cada ocorrência corresponde ao texto da unidade em análise. Mantenha os marcadores estáveis.
- Em `apps/api/src`, `main.ts` inicializa NestJS com Fastify, `app.module.ts` valida o contrato HTTP e `store.ts` concentra prazos, chaves e operações atômicas. Somente a API acessa Redis. A origem de escrita deve coincidir com `WEB_ORIGIN`. Teste alterações nos scripts Lua contra um Redis de teste isolado e confira expiração individual dos erros, deduplicação e ausência de TTL no total.
- As amostras em `tests/fixtures` são sintéticas. A suíte do Playwright usa servidores locais. Não aponte os testes para produção. Na Vercel, use um projeto com `vercel.json` na raiz. Somente `web` tem rota pública. Os handlers do Next.js para `GET /api/count` e `POST /api/events` chamam a `api` privada pelo binding `IDOC_INTERNAL_API_URL` em tempo de execução. Nunca defina essa variável manualmente. Preserve a origem do navegador e não encaminhe cookies nem credenciais. Teste com `vercel dev --local` e valide o artefato em prévia antes de registrar conformidade com o limite.

### Limites atuais dos adaptadores

A edição XLS cobre um subconjunto do BIFF8. Desenhos e imagens XLS bloqueiam a exportação, pois o adaptador ainda não reconstrói os objetos de desenho com segurança. DOCX e XLSX aceitam imagens PNG, JPEG e WebP estáticas e removem miniaturas de prévia. Preserve o bloqueio para estruturas não suportadas até haver testes de reabertura e comparação de integridade. Não reduza a cobertura para concluir uma análise parcial.

## Arquitetura obrigatória

Use um monorepo TypeScript com Turborepo, um gerenciador de pacotes e um único lockfile na raiz. Defina as tarefas de desenvolvimento, verificação de tipos, lint, testes e build na raiz. Declare entradas, saídas e dependências reais. Evite cache para servidores persistentes, testes contra serviços externos e tarefas que acessem segredos.

| Caminho | Responsabilidade | Limite |
| --- | --- | --- |
| `apps/web` | Next.js, i18n, navegação, ciclo do arquivo, OCR, adaptadores por formato e exportação | Importa regras e UI. Jamais envia o arquivo ou as regras à API. |
| `apps/api` | Node.js com NestJS e Fastify, validação HTTP, contador e logs com `@upstash/redis` | Não importa React, OCR, bibliotecas de documentos ou código da web. |
| `packages/rules` | Perfis LGPD, GDPR, HIPAA e Credentials, compilação de regras manuais, detecção e união de intervalos | Funções puras, sem DOM, armazenamento, rede ou dependência dos apps. |
| `packages/ui` | Componentes compartilháveis do shadcn/ui, tokens, acessibilidade, estados e histórias do Storybook | Recebe dados e callbacks. Não conhece perfis legais, arquivos ou Redis. |

Nenhum pacote importa um app. Exponha apenas entradas públicas de cada pacote. Use React Query somente quando houver um problema concreto de sincronização ou cache que justifique a dependência. Uma leitura de contador e um evento por operação podem usar fetch com AbortSignal.

## Fluxo e ciclo de vida

1. O cabeçalho exibe a marca iDoc e as opções “Analyze and edit” e “About the project”, com traduções “Analisar e editar” e “Sobre o projeto”. Ofereça troca de idioma e tema. Mantenha “View source on GitHub” explícito e visível também no celular.
2. A área principal aceita um arquivo por vez pelo seletor nativo ou por arrastar e soltar. Mostre os formatos aceitos e o limite de 4 MB antes da seleção. O contador global vem imediatamente abaixo. O estado inicial, o carregamento, o zero confirmado e a indisponibilidade são distintos.
3. Use a mesma validação para o seletor e o drop. Aceite exclusivamente `.xls`, `.xlsx`, `.docx`, `.pdf`, `.jpeg`, `.jpg`, `.webp` e `.png`, sem diferenciar maiúsculas de minúsculas. Confira o limite inclusivo de 4 MB (4.000.000 bytes) antes de ler os bytes. Rejeite entradas vazias ou múltiplas e valide assinatura, estrutura e coerência com a extensão. MIME isolado não comprova o formato. Em caso de excesso de tamanho ou formato inválido, descarte a seleção, limpe o input, anuncie a causa e permita escolher outro arquivo imediatamente.
4. A seleção válida abre a modal com os perfis em seleção múltipla e controles para adicionar e remover várias regras manuais. Cada regra tem seu próprio tipo, literal ou regex. Compare valores fixos sem diferenciar maiúsculas e minúsculas e trate metacaracteres literalmente. Aceite perfis, regras manuais ou ambos. Explique o alcance de cada perfil. Exija pelo menos uma regra válida e identifique a linha com erro antes de iniciar. Descarte todas as regras manuais ao limpar o arquivo.
5. “Analyze file” captura as regras, mostra o progresso na modal e impede confirmações duplicadas. Enquanto a execução estiver ativa, ofereça “Cancel analysis” ou “Cancelar análise”. Fechar a modal por “×”, Escape ou clique externo cancela a análise pelo mesmo fluxo. Informe essa consequência junto ao progresso. Trocar tema ou idioma não interrompe a execução.
6. Sem correspondências, mantenha o diálogo aberto para ajustar as regras, sem gerar cópia nem contar a operação. Após produzir e validar a cópia, marque a execução como concluída antes de fechar a modal automaticamente. Exiba o resultado na área de entrada com “Download” e “×” e emita um único evento de sucesso. Downloads repetidos nunca incrementam o contador. Se o Redis falhar, preserve o download e sinalize que o contador está indisponível. Dê ao “×” um nome acessível que explique o descarte. Ao limpar, revogue URLs temporárias, libere buffers e restaure o foco no seletor.
7. Se a análise falhar, mantenha a modal aberta, preserve regras corrigíveis e indique a causa e a ação possível no idioma ativo. Separe padrão inválido, arquivo ilegível, proteção por senha, indisponibilidade de OCR, falta de recursos e exportação insegura. Envie à API apenas o código permitido. A falha no envio do log não deve esconder a falha original nem gerar recursão.
8. Ao cancelar, sair do site ou desmontar o componente responsável, invalide a execução, aborte requisições pendentes, encerre workers e renderizações e libere os recursos locais. Descarte progresso, regras, arquivo e cópia parcial. Ignore callbacks tardios, inclusive os de erro. Se a página continuar aberta, retorne ao seletor com foco e permita nova seleção imediata. Não gere download, incremento ou log de falha pelo cancelamento. Trate `pagehide` e o retorno pelo cache de navegação. Mudar de aba ou perder o foco não cancela a análise. Abortar HTTP não desfaz um incremento já confirmado no servidor.

## Análise integral em lotes e progresso

Processe o arquivo inteiro. Para documentos paginados, percorra todas as páginas na ordem original, uma por vez, em lotes consecutivos. Inclua o último lote mesmo quando incompleto. Não pare na primeira correspondência nem conclua que nada foi encontrado antes de terminar a análise. Preserve as correspondências nas fronteiras de lotes quando dividirem uma mesma unidade lógica.

- Use lotes dimensionados para o dispositivo. Libere recursos intermediários de cada página e dê tempo à interface para atualizar e responder ao toque. Verifique cancelamento entre unidades e durante operações longas.
- Em arquivos sem paginação estável, processe todos os blocos do Word, todas as abas e intervalos de células do Excel e todas as imagens incorporadas. Inclua conteúdo oculto e demais partes indicadas na matriz de integridade. Identifique a unidade real em andamento, sem inventar números de página.
- Considere uma página comprovadamente vazia como analisada e preserve sua posição. OCR sem texto reconhecido, por si só, não comprova uma página vazia. Se uma página ou outro componente não puder ser processado por inteiro, interrompa a exportação, identifique a unidade e a causa na modal e descarte a cópia parcial. Não registre sucesso.
- Mostre na modal o progresso e o controle de cancelamento durante a preparação, a análise, a exportação e a validação. Use barra de progresso acessível, texto traduzido e anúncio de mudanças de etapa para leitores de tela. Não dependa somente de cor ou animação.

| Etapa | Exemplo de feedback em português |
| --- | --- |
| Preparação | Preparando o arquivo… |
| Leitura e OCR | Lote 3 de 4 · Analisando página 13 de 24 · 12 páginas concluídas (50%) |
| Exportação | Gerando a cópia editada… |
| Validação | Conferindo o arquivo… |
| Sucesso com baixa confiança | 13 edições concluídas. Revise os trechos em amarelo antes de compartilhar. |
| Cancelamento | Análise cancelada. Selecione outro arquivo. |
| Falha de leitura | Não foi possível ler a página 13 de 24. Nenhuma cópia foi gerada. |

Os números acima são ilustrativos. Calcule o avanço da análise com as unidades concluídas sobre o total conhecido, sem contar a unidade em andamento. Se o total ainda for desconhecido, mostre a etapa com indicador indeterminado. Distinga o término da leitura da disponibilidade da cópia. Exiba o sucesso somente depois de validar a saída.

### Resultado da edição

Apresente na área de download um resumo local das ocorrências efetivamente editadas por campo, incluindo regras personalizadas, e o total. Liste cada ocorrência duvidosa com o campo, a indicação “Revisar” e a localização disponível, como página do PDF, seção do Word ou aba e célula do Excel. Identifique imagens incorporadas pela posição no documento. Não mostre o valor original nem envie o resumo ou as localizações ao servidor. Não duplique uma mesma edição por perfil, caixa de palavra ou lote. O contador global soma um arquivo por execução bem-sucedida. Gere o nome de saída inserindo `-redacted` antes da última extensão, independentemente do idioma. Por exemplo, `contrato.v2.pdf` vira `contrato.v2-redacted.pdf`. Ao descartar o arquivo, limpe também o progresso e o resumo.

## Catálogo inicial de detecção

A camada comum detecta e-mail, telefone e datas de nascimento com rótulo em inglês ou português. Ative-a somente se houver ao menos um perfil selecionado. Uma execução apenas com regras manuais usa exclusivamente essas regras. Combine os detectores dos perfis selecionados sem duplicar resultados. A aplicação não identifica automaticamente nomes e endereços em texto livre nesta versão. Para esses casos, oriente o uso de valor fixo ou regex.

| Perfil | Detectores adicionais |
| --- | --- |
| LGPD | CPF, CNPJ, RG com rótulo e registro acadêmico (RA) com rótulo |
| GDPR | IBAN e endereço IP |
| HIPAA | SSN dos EUA e número de prontuário acompanhado de rótulo identificador |
| Credentials | Usuários, senhas, tokens, chaves de API e segredos com rótulo, além de sequências com formato de JWT |

Use `[data_de_nascimento]`, `[rg]`, `[registro_academico]`, `[usuario]`, `[senha]` e `[credencial]` nos formatos editáveis. Preserve os rótulos. Trate esses valores e as coordenadas de OCR como sensíveis. Nunca inclua valores reconhecidos no resumo, em eventos ou em registros.

Preserve o agrupamento por linha e as caixas de palavras do Tesseract.js. Em `apps/web/lib/visual.ts`, associe rótulos a valores próximos ou alinhados logo abaixo. Em `packages/rules/src/context.ts`, mantenha as decisões de negócio independentes da escala da imagem. Exclua linhas digitáveis e números de boleto identificados dos detectores automáticos de CPF, CNPJ, SSN e telefone. Preserve a possibilidade de editar o código por regra manual. Com LGPD, classifique 11 dígitos consecutivos como telefone quando o rótulo de telefone estiver associado ao valor na mesma linha ou na mesma coluna logo acima. Sem esse contexto, mantenha a validação de CPF.

Em formulários, use `apps/web/lib/form.ts` para preparar a imagem temporária do OCR e localizar valores na mesma coluna dos rótulos, mesmo quando a leitura agrupa rótulos de outras colunas na mesma linha. Faça o mapeamento das caixas de volta às coordenadas originais antes do blur. Preserve a grade e as cores da imagem final fora das regiões editadas. Um CNPJ com quebra de linha após um separador gera uma ocorrência e deve ter todas as partes desfocadas. Teste com formulário sintético em fundo escuro e confirme que a idade e a data da matrícula permanecem intactas.

Ao alterar o processamento de layout, teste com os mesmos dígitos em um CPF e em um boleto, valores em colunas distintas e rótulos em linhas separadas. Confira pixels e marcadores das cópias. Cubra datas inválidas, vencimentos, RG, senhas entre aspas, credenciais de teste e execuções exclusivamente manuais.

Em DOCX, XLSX e XLS, use marcadores estáveis no formato `[nome_do_campo]`, como `[cpf]`, `[email]` e `[telefone]`. Use `[personalizado]` para a regra manual. Se um detector de perfil selecionado e a regra manual identificarem o mesmo valor, prevalece o marcador do tipo conhecido. A troca de idioma da interface não altera os marcadores.

### Confiança e revisão

Para PDF, imagem avulsa e imagem incorporada, use a menor confiança de OCR entre as palavras da ocorrência, sem arredondar antes da comparação. Aplique o critério à ocorrência inteira, inclusive se o identificador tiver formato reconhecível e dígitos verificadores inválidos.

| Confiança da ocorrência | Tratamento |
| --- | --- |
| 90% ou mais | Blur normal |
| Abaixo de 90% | Blur amarelo com desfoque efetivo, alerta de revisão e localização no resumo |

A baixa confiança permite baixar a cópia se a análise estiver completa e houver edições. Uma falha de leitura que impeça a análise integral bloqueia a exportação.

Em texto nativo de DOCX, XLSX e XLS, use apenas o marcador do campo, sem aplicar cor nem blur. Um CPF com dígitos verificadores inválidos continua sendo substituído por `[cpf]`. Indique a ocorrência duvidosa no resumo, sem destacar o marcador no arquivo.

## Segurança do processamento local

- Mantenha arquivo original, nome, conteúdo extraído, coordenadas, regras e resultado somente em memória durante a sessão. Nunca os grave em banco, localStorage, IndexedDB, histórico, URL, cache de aplicação, console, relatórios de falha ou telemetria. A cópia baixada fica sob controle do usuário.
- Execute leitura e edição apenas no cliente. Carregue sob demanda o adaptador necessário e os recursos do [Tesseract.js](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md). Hospede worker, WASM e modelos de inglês e português na própria origem. O cache de recursos públicos deve excluir dados dos documentos. Evite scripts de terceiros na superfície que manipula arquivos.
- Trate cada arquivo como entrada não confiável. Não imponha cortes arbitrários de páginas, megapixels, tamanho descompactado ou número de regras como critérios de admissão. Controle memória, descompressão e tempo de execução durante o processamento. Verifique alocações e aborte com erro específico se não for possível concluir com segurança. Não omita páginas para contornar limitações do dispositivo. Bloqueie macros, scripts, entidades externas e carregamento de recursos remotos. Nunca injete texto extraído como HTML.
- Mapeie cada trecho detectável à posição de origem. Preserve o vínculo entre índices normalizados, fragmentos de texto, células e coordenadas na escala e rotação corretas. Considere identificadores partidos entre segmentos contíguos. Não concatene células independentes de modo a produzir correspondências falsas.
- Em `packages/rules`, documente para cada detector o identificador, os perfis, a estratégia, exemplos positivos e negativos e limites conhecidos. Elimine sobreposições antes de editar. Impeça regex malformadas, correspondências vazias, explosão de resultados e travamento por retrocesso excessivo. Isole a execução com prazo ou use um motor de tempo limitado e documente a sintaxe suportada.
- Para PDF e imagem, aplique blur diretamente aos pixels de cada caixa delimitadora do Tesseract.js, com pequena margem limitada às bordas da página ou imagem. Uma correspondência parcial cobre a palavra inteira. Se o valor atravessar várias palavras, cubra cada palavra atingida. Preserve o original. Não substitua blur por tarja opaca. Avise que o desfoque pode permitir [recuperação parcial dos dados](https://petsymposium.org/popets/2016/popets-2016-0047.php).
- Gere um novo PDF composto apenas pelas páginas rasterizadas com o desfoque incorporado. Não copie camada de texto, anexos, objetos ou arquivo original. Avise antes da análise que o PDF perderá pesquisa e seleção de texto.
- Para DOCX, XLSX e XLS, substitua o dado pelo marcador e mantenha formato, extensão e integridade do restante da cópia. Execute inclusive a leitura e a escrita de XLS no navegador. Se houver risco de quebrar fórmulas, macros ou formatação ou de preservar o valor em revisões ocultas, bloqueie a exportação e informe a causa específica na modal. Não converta silenciosamente nem entregue resultado parcial. Não conte a tentativa como edição.
- Nunca prometa detecção perfeita, anonimização garantida ou certificação LGPD, GDPR ou HIPAA. Oriente a revisão da cópia antes de compartilhá-la.

| Família | Verificações indispensáveis |
| --- | --- |
| PDF | Testar texto nativo, página escaneada e página mista. Verificar pixels, texto selecionável, anotações, formulários, anexos, metadados e revisões anteriores. |
| Imagem | Aplicar o desfoque nos pixels antes da codificação. Verificar rotação, transparência, miniaturas, EXIF e outros metadados. |
| DOCX | Inspecionar texto dividido em runs, cabeçalhos, rodapés, comentários, histórico de revisão, propriedades, imagens e objetos incorporados. |
| Excel | Examinar strings compartilhadas e inline, planilhas ocultas, fórmulas e seus valores em cache, notas, nomes definidos, vínculos, objetos e propriedades. |

### Integridade de arquivos editáveis

Execute OCR em todas as imagens incorporadas em DOCX, XLSX e XLS. Aplique o mesmo desfoque por confiança e reinsira as imagens editadas preservando dimensões e posição em cada ocorrência. Verifique que a cópia não retém a versão original da imagem editada em outra parte interna. Se a análise ou reinserção segura for impossível, bloqueie a exportação inteira com o motivo.

Compare a estrutura antes e depois. Em DOCX, trate uma correspondência que atravessa [trechos com formatação diferente](https://learn.microsoft.com/en-us/office/open-xml/word/working-with-paragraphs) sem reescrever o parágrafo inteiro como texto simples. Em Excel, diferencie a [fórmula do último resultado calculado](https://learn.microsoft.com/office/open-xml/spreadsheet/working-with-formulas). Verifique células dependentes, estilos, nomes e ordem das abas.

Inclua um caso em que uma regra manual e um perfil detectam o mesmo e-mail. Verifique que a cópia contém apenas `[email]` no local da correspondência. Teste também o bloqueio de uma cópia que manteria o valor em uma revisão oculta.

Antes de adotar um adaptador de XLS, teste leitura, escrita e reabertura de um arquivo BIFF8 com fórmulas, formatação e células sem correspondência. Abrir sem erro é insuficiente. A documentação do SheetJS CE distingue [suporte a fórmulas por formato](https://docs.sheetjs.com/docs/csf/features/formulae/) de [suporte à escrita do arquivo](https://docs.sheetjs.com/docs/api/write-options/). Essa referência não define a escolha da biblioteca.

## API, Upstash e Vercel

Use o recurso Redis existente `upstash-idoc-counter` via `@upstash/redis` exclusivamente na API. Ele guarda métricas e falhas operacionais. Não crie banco de documentos, endpoint de upload ou outro recurso Redis. O nome do recurso não é a credencial nem obriga um nome específico para as chaves.

| Operação | Entrada permitida | Efeito |
| --- | --- | --- |
| Consultar total | Nenhum dado do arquivo | Ler o inteiro global sem expiração e sem cache obsoleto. Uma chave ausente em leitura bem-sucedida representa zero. |
| Registrar edição | Identificador aleatório efêmero da operação, sem relação com o conteúdo | Deduplicar e incrementar atomicamente no Redis, devolver total atualizado. Usar o mesmo identificador ao repetir uma chamada. |
| Registrar falha | Código de uma lista fechada | Registrar somente horário do servidor e código em lista ou stream Redis separado, com acesso restrito. Conservar no máximo os 1.000 erros mais recentes por até 30 dias. Descartar ao atingir qualquer limite, inclusive sem novas gravações. Nunca expor leitura pública de logs. |

- Rejeite campos extras, formatos incorretos, identificadores inválidos, tipos de conteúdo indevidos e valores fora dos limites. Calcule o incremento no servidor. Não aceite totais enviados pelo navegador. Não grave nomes, texto, regex, hashes do arquivo, stack traces brutos, IP ou agentes de usuário nos logs funcionais.
- Proteja as escritas contra abuso com limitação de taxa e verificação de origem adequada à topologia. O endpoint público de eventos recebe declarações do cliente e não consegue comprovar uma edição sem acesso ao documento. Documente essa limitação do total. Deduplicação deve cobrir a janela de tentativas, inclusive concorrentes. Isole desenvolvimento, testes e prévias da contagem de produção.
- Configure limite de corpo de 4 MB (4.000.000 bytes) no Fastify e limites de esquema bem menores para os eventos. Devolva HTTP 413 para excesso de tamanho. O limite do produto vale mesmo com processamento local. A [Vercel documenta](https://vercel.com/docs/functions/limitations) 4,5 MB por padrão para a requisição e 250 MB descompactados para a função Node.js. Verifique o artefato final da API, incluindo dependências. Não conte apenas o tamanho do JavaScript compilado.
- Use prazo curto e explícito para a função na Vercel Hobby, com prazo menor para a chamada ao Redis e tentativas limitadas ao orçamento restante. OCR local tem prazo independente e não mantém requisição HTTP em aberto. Não use contador simulado nem substitua uma falha de conexão por zero.
- Conecte o recurso ao projeto único da Vercel. Somente o NestJS usa `IDOC_KV_REST_API_URL` e `IDOC_KV_REST_API_TOKEN`. Aceite também pares completos com os prefixos `UPSTASH_REDIS_REST_` e `KV_REST_API_`. Não misture credenciais dos dois pares. Nunca use prefixo `NEXT_PUBLIC_` para segredos. Versione apenas nomes vazios no exemplo de ambiente. Valide em prévia a comunicação entre [Next.js e NestJS](https://vercel.com/docs/frameworks/backend/nestjs), o timeout e a ausência de modelos OCR no bundle da API.

## Interface e acessibilidade

- Idioma inicial inglês, com português brasileiro. Centralize o catálogo, mantenha paridade de chaves e traduza instruções, exemplos, erros, nomes acessíveis e estados. Ajuste o atributo lang e a formatação numérica. Não confunda idioma da interface com idioma do documento.
- Use azul e branco no tema claro e contraste adequado no escuro. Centralize cores semânticas, foco, tipografia e espaçamentos em `packages/ui`. Siga a [configuração shadcn/ui para monorepos](https://ui.shadcn.com/docs/monorepo) com aliases e exports coerentes, arquivos `components.json` alinhados em web e ui, mesmo estilo, base de cor e ícones. Reutilize componentes do pacote antes de criar variantes.
- Priorize a área de arquivo. O fluxo completo deve funcionar por toque, teclado e mouse, sem depender de hover ou arraste. Garanta foco visível, retorno de foco, controles com nome, área de toque confortável, contraste WCAG AA, mensagens anunciadas, movimento reduzido e modal utilizável com teclado virtual e zoom.
- A seção Sobre explica o contexto profissional, o processamento local, os limites do OCR e os dados enviados à API. Inclua [portfólio](https://www.carlitomurta.com), [LinkedIn](https://www.linkedin.com/in/carlitomurta/), [e-mail](mailto:carlitomurtaramalho@gmail.com) e [GitHub de Carlito Murta](https://github.com/carlitomurta). O link destacado “Ver código no GitHub” abre o [repositório público do iDoc](https://github.com/carlitomurta/idoc) nos dois idiomas.

## Qualidade e critérios de entrega

Use TypeScript estrito. Trate dados externos como desconhecidos até a validação. Evite `any` implícito, coerções sem prova, duplicação de regras e abstrações sem uso concreto. Prefira mudanças pequenas, nomes claros e funções com responsabilidades verificáveis. Centralize constantes e mensagens. Não suprima alertas para fazer a validação passar. Execute Oxlint no front, back e pacotes, verificação de tipos e build de produção.

| Verificação | Evidência exigida |
| --- | --- |
| Vitest em rules | Positivos, negativos, limites, Unicode, perfis combinados, sobreposição, literal com metacaracteres, regex inválida, vazia e custosa. |
| Vitest em web | Tamanho no limite e um byte acima, seleção e drop, estados do diálogo, limpeza, aborto, retorno tardio, mapeamento de posições e exportação por formato. |
| Vitest em api | Validação estrita, 413, deduplicação, concorrência, timeouts, falhas do Redis, sanitização e ausência de segredos nas respostas. |
| Storybook em ui | Histórias e testes de interação dos componentes compartilhados em ambos os temas. Cobrir teclado, foco, desabilitado, carregamento, alerta, erros, tradução longa e telas estreitas quando aplicáveis. |
| Playwright na web | Testar todas as telas e estados no desktop e mobile, em inglês e português, claro e escuro. Verificar navegação, contatos, área de arquivo, regras, andamento, cancelamento, erro, recuperação, download e reinício. Verificar overflow, recortes e foco. |
| Playwright na API | Exercitar o servidor HTTP real, resposta do contador, eventos válidos e inválidos, repetição simultânea, indisponibilidade e limites. Distinguir teste com dublê de integração real com Redis isolado. |
| Privacidade e saída | Usar marcadores sintéticos exclusivos. Inspecionar requisições, logs e armazenamento. Reabrir a cópia, inspecionar a estrutura e comparar os pixels dentro e fora das caixas de blur. Em documentos editáveis, confirmar os marcadores e procurar resíduos do valor substituído, inclusive em partes internas. Conferir que dados fora da seleção permanecem utilizáveis. |
| Vercel | Registrar tamanho descompactado, limites configurados, tempo de resposta, integração com o recurso correto e resultado dos testes em prévia. Não validar contagem usando eventos sintéticos em produção. |

Inclua um documento com mais de 50 páginas, dentro dos 4 MB, com dados somente na última página e lote final incompleto. Cubra uma página vazia entre páginas com dados e uma falha tardia que impeça download e incremento. Teste o progresso real até a validação. Cancele por botão, “×”, Escape e clique externo, inclusive durante a exportação. Verifique que callbacks tardios não reabrem a modal, não geram eventos e não afetam outra seleção. Confirme que o fechamento automático por sucesso preserva o download. Confira no celular e desktop o resumo, o alerta de baixa confiança, os dois tipos de blur, o nome baixado e o descarte das regras. Teste imagens incorporadas com posição e dimensões preservadas, formato proibido seguido de nova seleção, regras mistas e retenção por idade e quantidade sem expirar o contador.

Verifique 89,9%, 90% e uma ocorrência com palavras de 98% e 85%. Espere, respectivamente, blur amarelo, normal e amarelo em toda a ocorrência. Confira a localização sem o valor original e um CPF inválido em texto nativo substituído por `[cpf]` sem destaque. Teste a fronteira de 4.000.000 e 4.000.001 bytes no navegador e o limite de corpo na API, separando os erros de esquema do HTTP 413.

Cubra pelo menos uma execução com OCR local real e um caso negativo por família. Simulação de viewport não prova execução em aparelho físico. Informe o que foi executado, o que falhou e o que ainda depende de credenciais ou dispositivo. Não declare deploy, auditoria ou integração concluídos sem evidência.

## Ferramentas de trabalho

Use Graphify para navegar quando houver código indexado e confirme detalhes nos arquivos. Para documentação atual de biblioteca ou serviço use Context7, primeiro `resolve-library-id` e depois `query-docs` por conceito. Use frontend-design para planejar e revisar a composição, unslop para auditar o resultado e Ponytail para evitar código redundante. Use grill-me de Matt Pocock para decisões de produto em aberto. Não envie arquivos de usuários a essas ferramentas.
