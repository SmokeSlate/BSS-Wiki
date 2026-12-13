# Discord support bridge

[MBF Tools](https://discord.com/channels/1385295315245989999/1441397893570232411) handles web support in SmokeServer’s private `#support-logs` channel. The first web message starts a public thread within that channel. Reply inside the thread to reach the player. The Worker maps the thread ID to the conversation, so renaming a thread is safe. Messages in the parent channel, bot messages and webhooks stay out of the chat.

Players see the staff member’s server nickname or Discord display name and any attachment links. MBF Tools expands a recognized `!snippet` with its arguments. Once the chat accepts it, the bot posts a named copy in Discord. For ordinary replies, a silent “Delivered to web chat” confirmation disappears after five seconds. This confirms the chat saved the reply. The player may still be offline. A ⚠️ means delivery could not be confirmed. Check the player’s chat before retrying.

## Discord commands

Use these commands inside an existing player thread under `#support-logs`. The bot checks the thread's parent, owner and chat ID before sending a request. The confirmation and version result are private to the staff member who ran the command. The thread also records who sent a request.

| Command | Result |
| --- | --- |
| `/diagnostic` | Ask the player to review a diagnostic. Players without in-app requests can use Share Debug Logs and send the code in chat. |
| `/screenshot` | Ask for a screenshot the player can review before sharing. |
| `/recording` | Ask for a 15-second recording. The player can also attach a video manually. |
| `/app-version` | Check the last reported MBF Tools version against the latest stable APK release. No message goes to the player. |

Requests expire in 30 minutes. The link opens a review screen. The player decides whether to capture or send anything.

The version check reads the 100 most recent thread posts for an in-app version or a player-shared diagnostic. A shared diagnostic describes the app at upload time. The bot also checks new log links and reports the version in Discord. An older Studio client can identify itself without a version number. In that case the bot reports the version as unknown until a diagnostic is available.

## Typing and live replies

When a player types in an existing chat, MBF Tools shows Discord’s native typing indicator in that thread. Staff typing in the thread triggers “Support is typing” on the website. Draft text stays on the sender’s device. The indicator expires after about ten seconds of inactivity.

The bot opens an authenticated WebSocket to `wss://chat.mbf.tools/api/discord/activity`. Only conversation IDs and event types travel over the socket. The gateway accepts typing events from a visitor only while the Worker has authorized a live stream with the same chat ID and token. When a reply is saved, the browser fetches the latest messages immediately. If the socket drops, the ordinary message stream continues and the bot reconnects automatically.

## Hosting and handoff

On `discordbot2`, SmokeBot runs the public API at `botapi.sm0ke.org`. It authenticates `POST` and `PUT` requests to `/api/support-chat/messages` and forwards new work to MBF Tools on loopback port 8081. The dedicated Discord client only handles support. Both processes use the same SQLite file for snippets, thread IDs and message revisions.

Deploy `main.py`, `storage.py`, `support_bridge.py`, `support_chat.py`, `support_commands.py` and `support_bot.py` from the [bot repository](https://github.com/SmokeSlate/discordBots/tree/main/SmokeBot) in the same working directory. Start the updated SmokeBot before enabling `mbf-support.service`. The unit loads the dedicated Discord token from the root-only file `/etc/mbf-support/token` via systemd credentials. Neither the Worker nor the chat container needs a Discord token.

Enable the Message Content intent and grant MBF Tools View Channel, Send Messages, Create Public Threads, Send Messages in Threads, Read Message History and Add Reactions in the support channel.

Check the service on the bot host with these commands.

```sh
systemctl is-active mbf-support.service
curl -sS http://127.0.0.1:8081/healthz
curl -sS http://127.0.0.1:8080/healthz
```

The port 8081 health check reports `ready` for the Discord connection and `activity` for the WebSocket. On first startup, MBF Tools waits for Discord access and the shared key before recording both bot IDs and the handoff time in `support-bot-owner`. SmokeBot then ignores incoming support messages to prevent duplicate replies. Restarting either process preserves that choice. If MBF Tools goes offline, restore the service or its channel permissions. Restart it after deploying updated bot modules.

## Edits and deletions

The staff workspace lets staff edit support replies and delete either side of the conversation. A deleted message remains visible with a strike through its text in staff history. Staff cannot rewrite a player's words.

Changes saved through the dashboard and the player gateway trigger authenticated refresh signals. Open chats use the existing event stream. The staff inbox uses `/api/events` with its session cookie. Both ends fetch the current history and reconcile edits and deletions. With an older Worker, the dashboard also sends the saved revision to the gateway for Discord delivery.

The visitor gateway on mm-1 reads a message before deleting it and forwards authorized edits and deletions with `PUT`. If the Worker returns `discordSync: true`, it handles the revision directly and the gateway skips its own relay.

SmokeBot edits Discord posts it wrote before the handoff. MBF Tools edits its own posts, including new posts in older threads. The bridge stores post IDs for each web message. It reuses those IDs and adds or removes continuation posts as needed. For older posts without saved IDs, the original bot looks for a unique match near the send time. If the match is ambiguous, it posts the revision separately. Revision timestamps prevent delayed updates from undoing an edit or deletion.

Deletion hides the message from the visitor and bot inbox. The admin API retains the text, original text and deletion details. Discord keeps the last text with `[DELETE]` at the start of each post.

For a human-authored Discord post, dashboard changes appear in a separate bot message marked `[EDIT]` or `[DELETE]`. Only the original author can edit their Discord post. To sync changes made directly in Discord, deploy the Worker with `PATCH` and `DELETE` on `/api/discord/replies`. These routes check the Discord bridge credential and match the original reply by thread and message ID. The bot ignores changes to its own receipts and keeps snippet commands so removing a command can retract its web reply.

## Worker configuration

Set `SMOKEBOT_API_URL` to the public API origin and store `DISCORD_BRIDGE_KEY` with `npx wrangler secret put DISCORD_BRIDGE_KEY`. Configure the same random secret for both bot processes through `SUPPORT_CHAT_BRIDGE_KEY_FILE` or `SUPPORT_CHAT_BRIDGE_KEY`. Staff sign-in uses a separate key. The [visitor gateway](../chat/README.md) receives only a derived key for revisions.

MBF Tools sends replies to `/api/discord/replies`. The Worker deduplicates retries by Discord message ID. Keep the old hosted `chat` and `wiki-support-chat` triggers disabled to avoid duplicate delivery.

Run `node --test chat-worker/discord.test.mjs` from the wiki repository to check the relay against a temporary SQLite database.
