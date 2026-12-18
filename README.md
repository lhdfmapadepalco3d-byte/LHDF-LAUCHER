# LHDF Launcher

Concentramos nossos downloads de software no LHDF Launcher: mais fácil e organizado. Atualize e rode por aqui!

![Tela do LHDF Launcher](docs/tela.png)

O launcher mostra os programas LHDF (LHDF Mapa de Palco 3D, Ambiente DJ e CFF), e o cliente
**instala, atualiza, abre e desinstala** cada um com um clique, no Windows e no Mac.
A ativação por chave continua dentro de cada programa; o launcher não vende nada.

© 2026 Luis Henrique da Fonseca (LHDF). Todos os direitos reservados.

## Baixar

👉 **[Baixar o LHDF Launcher (versão mais nova)](https://github.com/lhdfmapadepalco3d-byte/LHDF-LAUCHER/releases/latest)**

- **Windows:** baixe `LHDF-Launcher-Instalador-x.y.z.exe` e abra. Se aparecer o aviso azul do Windows
  (SmartScreen), clique em **Mais informações › Executar assim mesmo**.
- **Mac:** baixe o `.dmg` (`arm64` para chip Apple M1/M2/M3…, `x64` para Intel) e arraste o app para
  **Aplicativos**. Na primeira vez, abra com **botão direito › Abrir**.

## Como funciona

- A lista de programas é o arquivo **`catalogo.json`** deste repositório. O launcher lê esse arquivo
  pela internet toda vez que abre (sem internet, usa a última lista salva).
- Para mudar a lista, os textos, as versões ou os links, **edite o `catalogo.json` aqui no GitHub**
  (ícone de lápis › Commit). Os clientes veem a mudança na próxima vez que abrirem o launcher.
  Não precisa gerar um launcher novo para isso.
- Os instaladores ficam na **pasta do Google Drive** indicada em `pastaDrive` no catálogo. O launcher
  lê a pasta sozinho e pega, de cada programa, o instalador **mais novo** pelo nome do arquivo.
  A pasta precisa estar compartilhada como **"Qualquer pessoa com o link"**.

### Como nomear os instaladores na pasta

O nome do arquivo precisa ter o **nome do programa** (campo `arquivo`) e a **versão**:

| Programa | Exemplo de nome |
|---|---|
| LHDF Mapa de Palco 3D | `LHDF-Mapa-de-Palco-3D-Instalador-1.9.0.exe` · `LHDF-Mapa-de-Palco-3D-1.9.0-Mac-arm64.dmg` · `...-Mac-x64.dmg` |
| Ambiente DJ | `Ambiente-DJ-Instalador-1.2.0.exe` · `Ambiente-DJ-1.2.0-Mac-arm64.dmg` |
| CFF | `CFF-Instalador-1.0.0.exe` |
| LHDF Launcher | `LHDF-Launcher-Instalador-1.0.1.exe` |

- Windows: arquivo `.exe` (o de 32 bits, com "32bits" no nome, é ignorado).
- Mac: `.dmg` com `arm64` no nome (chip Apple) e `x64` (Intel). Um `.dmg` só, sem isso no nome, serve para os dois.
- Maiúsculas, espaços e traços não importam. Outros arquivos da pasta (como `atualizacao.json`) são ignorados.
- Se quiser forçar um arquivo específico, cole o link dele em `windows.download` ou `mac.arm64` / `mac.x64`: o link escrito no catálogo tem prioridade sobre a pasta.

> O launcher lê o catálogo direto deste repositório, então ele precisa continuar **público**.
> Se um dia ficar privado, troque `CATALOG_URL` no `main.js` por um link público do `catalogo.json`.

## Campos do `catalogo.json`

| Campo | Para que serve |
|---|---|
| `pastaDrive` | Link da pasta do Google Drive com os instaladores. |
| `arquivo` | Parte do nome do arquivo que identifica o programa na pasta (ex.: `Mapa de Palco 3D`). |
| `launcher.versao` | Versão mais nova do próprio launcher. Se for maior que a instalada, aparece "Atualizar" no topo. |
| `launcher.windows.download`, `launcher.mac.arm64` / `x64` | Links do instalador do launcher. |
| `id` | Identificador fixo (`mapa-de-palco-3d`, `ambiente-dj`, `cff`). Programa novo: um nome simples, sem espaço. |
| `nome`, `resumo`, `descricao` | Textos do cartão. |
| `versao` | Versão mais nova publicada. Pode ficar vazio: o launcher usa a versão do nome do arquivo na pasta. Se for maior que a instalada, aparece "Atualizar". |
| `destaque` | `true` no programa que aparece no banner grande. |
| `site` | Link do botão "Saiba mais" (Instagram, site…). Vazio = sem botão. |
| `icone` | Só para programa novo: link `https://` de uma imagem quadrada. |
| `windows.nomeInstalado` | Nome exato que aparece em Configurações › Aplicativos. É assim que o launcher sabe se está instalado. |
| `windows.download` | Opcional: link de um `.exe` específico. Vazio = usa o mais novo da pasta; sem nada na pasta, o cartão mostra "Em breve". |
| `windows.atualizarSilencioso` | `true` = na atualização, o instalador roda sozinho (`/S`), sem telas. |
| `mac.app` | Nome do app na pasta Aplicativos (ex.: `Ambiente DJ.app`). |
| `mac.arm64`, `mac.x64` | Opcional: links de `.dmg` específicos (chip Apple e Intel). Vazio = usa a pasta. |

## Publicar uma versão nova de um programa

1. Suba o instalador novo na pasta do Google Drive, com a versão no nome (veja acima).
2. Pronto: quem tem a versão antiga vê "Atualizar" no launcher. Não precisa mexer no catálogo.

## Gerar o launcher (instalador)

**Versão nova para baixar:** aumente `version` no `package.json` (e `launcher.versao` no `catalogo.json`)
e crie uma tag `v` + versão (ex.: `v1.0.1`) em **Releases › Draft a new release**. O GitHub gera o
Windows e o Mac e coloca os instaladores na página de Releases sozinho.

Só para testar, sem publicar:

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
