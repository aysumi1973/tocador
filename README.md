# Tocador

Um tocador de músicas que funciona no navegador e pode ser instalado na tela inicial do celular (Android e iPhone). Quem ouve não precisa de conta nenhuma.

## Para quem ouve

- Abre o link do tocador e, se quiser, instala na tela inicial (as instruções estão no fim da página, em "Como instalar e privacidade").
- Vê as músicas e listas oficiais. Quando o administrador coloca uma música nova, ela aparece sozinha.
- Pode colocar músicas do próprio celular e criar listas próprias, misturando com as oficiais. Isso fica guardado só no aparelho da pessoa.
- Tem modo carro (botões grandes e tela sempre acesa), VU meter em 5 estilos e equalizador de 10 faixas.

## Para o administrador

1. Abra `admin.html` (o link "Área do administrador", no fim do tocador).
2. Na primeira vez, crie uma chave de acesso do GitHub seguindo os passos da própria página. A chave fica só no seu aparelho.
3. Toque em "Adicionar músicas" e escolha os MP3 baixados do Suno. Em cerca de 1 minuto as músicas aparecem para todos.
4. Para a letra, toque em "Letra" ao lado da música, cole a letra do Suno e toque em "Sincronizar automaticamente". Funciona melhor no computador, no Chrome ou no Edge. Se algum verso ficar fora do tempo, use "Ajustar à mão".

## Como funciona

- O app é publicado pelo GitHub Pages, direto da branch `main`.
- As músicas oficiais ficam na pasta `musicas/`, e a lista delas fica em `musicas/catalog.json`. A página de administrador grava as duas coisas num único commit.
- O GitHub Pages publica sites de até cerca de 1 GB, o que dá por volta de 250 músicas em MP3.

## Segurança e privacidade

- O tocador não usa contas, cookies de rastreamento, anúncios nem serviços de terceiros. Uma regra de segurança da página (CSP) impede que ela carregue qualquer coisa de fora.
- As músicas e listas que cada pessoa coloca no próprio celular nunca saem do aparelho.
- A chave de administrador não fica no repositório. Ela é guardada só no aparelho do administrador e vale só para este repositório, com permissão apenas para o conteúdo dos arquivos.
- A sincronização automática da letra usa reconhecimento de voz (Whisper, via [Transformers.js](https://github.com/huggingface/transformers.js) 4.3.2) baixado da internet só na área do administrador. Ele roda num processo separado (`sync-worker.js`), que não tem acesso à chave do GitHub, e recebe apenas o áudio da música.
- O repositório é público: qualquer pessoa com o link pode ouvir e baixar as músicas oficiais.

## Bibliotecas

- `vendor/mediabunny-1.66.0.min.js`: [Mediabunny](https://github.com/Vanilagy/mediabunny) 1.66.0, sem alterações, licença MPL-2.0 (veja `vendor/mediabunny-LICENSE`). É usada só na página de administrador, para converter WAV num formato mais leve.
