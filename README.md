# LHDF Launcher

Concentramos nossos downloads de software no LHDF Launcher: mais fácil e organizado. Atualize e rode por aqui!

![Tela do LHDF Launcher](docs/tela.png)

O launcher mostra os programas LHDF (LHDF Mapa de Palco 3D, Ambiente DJ e CFF), e o cliente
**instala, atualiza, abre e desinstala** cada um com um clique, no Windows e no Mac.
A ativação por chave continua dentro de cada programa; o launcher não vende nada.

© 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.

## Como funciona

- A lista de programas é o arquivo **`catalogo.json`** deste repositório. O launcher lê esse arquivo
  pela internet toda vez que abre (sem internet, usa a última lista salva).
- Para mudar a lista, os textos, as versões ou os links, **edite o `catalogo.json` aqui no GitHub**
  (ícone de lápis › Commit). Os clientes veem a mudança na próxima vez que abrirem o launcher.
  Não precisa gerar um launcher novo para isso.
- Os instaladores ficam no **Google Drive**. No catálogo, basta colar o link de compartilhamento
  ("Qualquer pessoa com o link"), do jeito que o Drive entrega.

> O launcher lê o catálogo direto deste repositório, então ele precisa continuar **público**.
> Se um dia ficar privado, troque `CATALOG_URL` no `main.js` por um link público do `catalogo.json`.

## Campos do `catalogo.json`

| Campo | Para que serve |
|---|---|
| `launcher.versao` | Versão mais nova do próprio launcher. Se for maior que a instalada, aparece "Atualizar" no topo. |
| `launcher.windows.download`, `launcher.mac.arm64` / `x64` | Links do instalador do launcher. |
| `id` | Identificador fixo (`mapa-de-palco-3d`, `ambiente-dj`, `cff`). Programa novo: um nome simples, sem espaço. |
| `nome`, `resumo`, `descricao` | Textos do cartão. |
| `versao` | Versão mais nova publicada. Se for maior que a instalada no PC do cliente, aparece "Atualizar". |
| `destaque` | `true` no programa que aparece no banner grande. |
| `site` | Link do botão "Saiba mais" (Instagram, site…). Vazio = sem botão. |
| `icone` | Só para programa novo: link `https://` de uma imagem quadrada. |
| `windows.nomeInstalado` | Nome exato que aparece em Configurações › Aplicativos. É assim que o launcher sabe se está instalado. |
| `windows.download` | Link do `.exe` no Google Drive. Vazio = cartão mostra "Em breve". |
| `windows.atualizarSilencioso` | `true` = na atualização, o instalador roda sozinho (`/S`), sem telas. |
| `mac.app` | Nome do app na pasta Aplicativos (ex.: `Ambiente DJ.app`). |
| `mac.arm64`, `mac.x64` | Links do `.dmg` (chip Apple e Intel). |

## Publicar uma versão nova de um programa

1. Suba o instalador novo na pasta do Google Drive e copie o link de compartilhamento.
2. No `catalogo.json`, troque o link e aumente a `versao` do programa.
3. Pronto: quem tem a versão antiga vê "Atualizar" no launcher.

## Gerar o launcher (instalador)

- **Windows (.exe):** aba **Actions** › **Gerar versão Windows** › **Run workflow** › baixar em **Artifacts**.
- **Mac (.dmg):** aba **Actions** › **Gerar versão Mac** › **Run workflow** › baixar em **Artifacts**.

O instalador do Windows segue o padrão LHDF: telas em português, termos de uso, atalhos na
Área de Trabalho e no Menu Iniciar, desinstalador em Configurações › Aplicativos, sem pedir administrador.

## Testar no computador

```
npm install
npm start
```

Abrir `app/index.html` direto no navegador mostra a tela em modo demonstração.
