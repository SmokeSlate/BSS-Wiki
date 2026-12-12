# Discord support bridge

The support chat sends Discord work through the hosted SmokeBot API. It does not use a webhook, and the Worker never stores the Discord bot token.

When a visitor sends the first web message, the Worker posts a short information message in the configured support channel, creates a public thread from that message, and posts the visitor's message inside the thread. Later web messages use the saved thread ID.

`smokebotreply.py` is a hosted SmokeBot `message_all` script trigger. It sends human messages from managed Discord threads back to the matching web chat. It checks the thread's parent channel before making an HTTP request, and the Worker rejects thread IDs that are not mapped to a web conversation.

## Edits and deletions

The Worker creates threads with `POST /api/support-chat/messages`. The deployed visitor gateway forwards authorized edits and deletions with `PUT` on that endpoint. It reads the visitor's message before deletion because the Worker hides deleted messages from subsequent visitor requests.

The Worker source in this repo also supports sending revisions directly, including the original post. When it returns `discordSync: true`, the gateway skips its own relay. This keeps deployments compatible with both versions. SmokeBot stores the Discord post IDs for each web message in SQLite. Edits reuse those IDs, adding or removing continuation posts when the length changes. Each revision has a timestamp so a delayed request cannot overwrite a newer edit or undo a deletion.

Deleting a message hides it from the visitor and the bot inbox. The admin API retains the message text, original text and deletion details in the conversation history. Discord keeps the last text, with `[DELETE]` at the beginning of each post. Replies written by people in Discord stay under their authors' control.

For older conversations, SmokeBot looks for one matching sequence of its own posts near the original send time. If it cannot identify the original posts, it posts the current revision separately to avoid changing the wrong message.

Deploy SmokeBot with `support_chat.py` before publishing the Worker. Run `node --test chat-worker/discord.test.mjs` with Node 24 to check the relay against a temporary SQLite database.

## Discord bot permissions

The bot needs these permissions in the support channel:

- View Channel
- Send Messages
- Create Public Threads
- Send Messages in Threads
- Read Message History

Enable the Message Content intent for SmokeBot so the script trigger can read staff replies and attachments.

## Worker configuration

Set these values in Cloudflare before deploying:

```sh
npx wrangler secret put DISCORD_BRIDGE_KEY
```

Set `SMOKEBOT_API_URL` as a Worker variable. `DISCORD_BRIDGE_KEY` must be a separate random secret shared only with SmokeBot. SmokeBot itself owns the Discord token and support-channel ID.

Create the trigger at [bot.sm0ke.org/scripts](https://bot.sm0ke.org/scripts/) with these settings:

- Name: `wiki-support-chat`
- Event: `message_all`
- Pattern: empty
- Match type: `contains`
- Allowed channels: empty, because each conversation creates a new thread
- Enabled: yes

Paste the script into the editor and replace its bridge-key placeholder there. Keep the checked-in placeholder unchanged so the key does not enter Git history.

After deployment, delete the retired `DISCORD_WEBHOOK_URL` Worker secret.
