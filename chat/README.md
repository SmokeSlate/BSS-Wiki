# Beat Saber support

[Chat](https://chat.mbf.tools/) runs on mm-1 in `/opt/stacks/bss-chat`. Docker Compose runs the Node service and a named Cloudflare Tunnel. The service forwards visitor messages, presence and live replies to the existing Worker at `https://bsm-api.sm0ke.org`. D1 keeps conversation history. [MBF Tools](../chat-notif/README.md) handles Discord support. The bot and the admin dashboard send staff replies to the Worker directly.

## Embed on mbf.tools

```html
<iframe
  src="https://chat.mbf.tools/?embed=1"
  title="Beat Saber support"
  allow="fullscreen"
  style="width:100%; height: min(740px, 90dvh); border:0"
></iframe>
```

The frame accepts a five-character diagnostic code from its parent on `https://mbf.tools`. Wait for readiness and check both the sender and origin.

```js
const frame = document.querySelector('iframe[title="Beat Saber support"]')
const chatOrigin = 'https://chat.mbf.tools'
window.addEventListener('message', event => {
  if (event.origin !== chatOrigin || event.source !== frame.contentWindow) return
  if (event.data?.type === 'mbf:ready' && typeof logCode === 'string') {
    frame.contentWindow.postMessage({ type: 'mbf:log', code: logCode }, chatOrigin)
  }
  if (event.data?.type === 'mbf:reply') {
    // Show an unread indicator if the panel is closed.
  }
})
```

The standalone link `https://chat.mbf.tools/?log=abc12` also fills in the draft. Both paths leave sending to the visitor. The frame sends no messages, credentials or diagnostic data to the parent. Browsers may partition embedded storage.

## Deploy and test

Copy the contents of this directory to the deployment directory without replacing `tunnel.json`, `revision.key` or the Docker volume. Only mm-1 needs the tunnel credential file. Give UID 65532 read access to that file. Keep the Cloudflare account certificate off the server.

```sh
docker compose up -d --build --wait
docker compose restart tunnel  # after changing tunnel.yml
curl -f http://127.0.0.1:8791/health
```

The gateway on mm-1 mounts `revision.key` read-only for UID 1000. This credential is the hex HMAC-SHA256 of the UTF-8 string `bss-visitor-revisions-v1` using the SmokeBot bridge secret as the key. Provision it over SSH from the bot server when rotating the bridge secret. Never copy the full bridge secret to mm-1. SmokeBot restricts this credential to revising web messages in the configured support channel. It resolves the conversation ID to a thread itself.

For local development, install Node 24 and ffprobe, then run `npm ci`, `npm test` and `npm start`. Set `CHAT_WORKER` to a test Worker before sending messages. By default the service connects to live support.

## Media

The browser reserves each file with `POST /api/uploads` and sends 8 MiB chunks by offset. It can retry a chunk without appending it twice. The limit is 500 MiB per file, four per message and 50 GiB for all uploads including reservations. Abandoned reservations expire after 30 minutes. Restarting the process clears partial files.

The named volume `uploads` holds the media. Only validated files get a random read URL. Anyone with that URL can view the file, including people who receive it in Discord. The hourly cleanup removes files after 30 days. Deleting a message does not revoke a link or remove Discord copies.

## Wiki routing

The public wiki is [wiki.mbf.tools](https://wiki.mbf.tools/). The tunnel requests the existing GitHub Pages site using its configured host header. Keep the Pages host in sync with `tunnel.yml`. Wiki links and search metadata use the new domain. Old wiki pages forward the browser with the original path, query and fragment. The old support page can transfer its stored conversation via a form POST and a short-lived cookie. No token goes in a URL.
