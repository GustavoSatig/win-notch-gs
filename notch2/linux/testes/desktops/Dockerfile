# Imagem da bateria dos desktops: Debian 13 com os WMs de X11, o Xvfb e o Electron do notch. Sem o código do notch (ele é montado na hora).
# Construir e rodar: rodar.ps1 (contexto = notch2/linux; o Dockerfile.dockerignore deixa entrar só os dois package*.json).
# node:24-trixie-slim = debian:trixie-slim + Node 24: o casos.js precisa do WebSocket do próprio Node, e o Node do Debian 13 (20) não tem.
FROM node:24-trixie-slim

# Linhas: X e ferramentas · WMs e compositor · Plank · esquemas (gsettings) · OpenGL por software · bibliotecas do Electron · fontes
RUN export DEBIAN_FRONTEND=noninteractive \
  && apt-get update \
  && apt-get install -y --no-install-recommends \
    xvfb xterm xdotool scrot x11-utils dbus-daemon \
    i3-wm openbox xfwm4 marco mutter muffin kwin-x11 picom \
    plank \
    libglib2.0-bin gsettings-desktop-schemas mate-desktop-common cinnamon-desktop-data xfconf \
    libgl1-mesa-dri libglx-mesa0 libegl1 \
    libgtk-3-0t64 libnss3 libasound2t64 libgbm1 libnotify4 libxss1 libxtst6 \
    fonts-dejavu-core xfonts-base librsvg2-common adwaita-icon-theme \
  && rm -rf /var/lib/apt/lists/* \
  && install -d -m 1777 /tmp/.X11-unix

# Dependências do notch e o Electron, nas versões do package-lock.json. O npm confere cada pacote pelo integrity do lock; o install.js do
# pacote electron baixa o programa e confere o sha256 pelo checksums.json que vem nele. O ldd acusa já aqui uma biblioteca que falte.
WORKDIR /opt/notch
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund \
  && node node_modules/electron/install.js \
  && test -x node_modules/electron/dist/electron \
  && ! ldd node_modules/electron/dist/electron | grep 'not found' \
  && rm -rf /root/.npm /root/.cache

# O marco e o muffin não abrem sem os esquemas do daemon de ajustes do desktop deles. O programa em si puxaria o desktop inteiro:
# do pacote entram só os arquivos de esquema.
RUN apt-get update \
  && cd "$(mktemp -d)" && chmod 755 . \
  && apt-get download mate-settings-daemon-common cinnamon-settings-daemon \
  && for f in *.deb; do dpkg-deb -x "$f" x || exit 1; done \
  && cp x/usr/share/glib-2.0/schemas/* /usr/share/glib-2.0/schemas/ \
  && glib-compile-schemas /usr/share/glib-2.0/schemas \
  && rm -rf "$PWD" /var/lib/apt/lists/*

# Usuário comum que já vem na imagem do Node (uid 1000)
USER node
WORKDIR /home/node
