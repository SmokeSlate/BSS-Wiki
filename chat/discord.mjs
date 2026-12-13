const DISCORD_MESSAGE_LENGTH = 2000;

export function discordRevision(latest, includeOriginal = true) {
  const sender = sanitizeDiscordLabel(latest.senderName || (latest.role === "support" ? "Support" : "Guest"));
  const role = latest.role === "support" ? "Support" : "User";
  const prefix = `**${role} · ${sender}**\n`;
  const marker = latest.deletedAt ? "[DELETE] " : latest.discordCorrection ? "[EDIT] " : "";
  const body = {
    webMessageId: latest.id,
    createdAt: latest.createdAt,
    revision: Math.max(latest.createdAt, latest.editedAt || 0, latest.deletedAt || 0),
    deleted: Boolean(latest.deletedAt),
    chunks: splitDiscordMessage(prefix, latest.text, marker),
  };
  if (includeOriginal) {
    body.originalChunks = splitDiscordMessage(prefix, latest.originalText || latest.text);
  }
  return body;
}

function splitDiscordMessage(prefix, text, marker = "") {
  const limitPerPost = DISCORD_MESSAGE_LENGTH - marker.length;
  const firstLimit = limitPerPost - prefix.length;
  const chunks = [];
  let remaining = String(text || "");
  let first = true;
  while (remaining) {
    const limit = first ? firstLimit : limitPerPost;
    let cut = Math.min(limit, remaining.length);
    if (cut < remaining.length) {
      const newline = remaining.lastIndexOf("\n", cut);
      const space = remaining.lastIndexOf(" ", cut);
      const boundary = Math.max(newline, space);
      if (boundary > Math.floor(limit * 0.6)) {
        cut = boundary;
      }
    }
    // Keep both UTF-16 code units of an emoji in the same Discord post.
    if (cut < remaining.length && /[\uD800-\uDBFF]/.test(remaining[cut - 1])) cut--;
    const part = remaining.slice(0, cut).trim();
    if (part) {
      chunks.push(`${marker}${first ? prefix : ""}${part}`);
    }
    remaining = remaining.slice(cut).trimStart();
    first = false;
  }
  return chunks;
}

export function sanitizeDiscordLabel(value) {
  return String(value || "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[*_`~|<>@]/g, "")
    .trim()
    .slice(0, 80);
}
