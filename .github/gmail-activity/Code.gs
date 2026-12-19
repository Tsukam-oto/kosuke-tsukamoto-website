function doPost(event) {
  const properties = PropertiesService.getScriptProperties();
  const expected = properties.getProperty("ACTIVITY_GMAIL_KEY");
  let supplied;
  try {
    supplied = JSON.parse(event.postData.contents).key;
  } catch (_) {
    return activityResponse({error: "denied"});
  }
  if (!activityKeyMatches(expected, supplied)) return activityResponse({error: "denied"});

  try {
    const account = properties.getProperty("ACTIVITY_GMAIL_ACCOUNT");
    if (!account || Gmail.Users.getProfile("me").emailAddress !== account) {
      return activityResponse({error: "account"});
    }
    const counts = countActivityNotices();
    return activityResponse({received: counts.voice + counts.ep, receipts: counts});
  } catch (_) {
    return activityResponse({error: "gmail"});
  }
}

function activityKeyMatches(expected, supplied) {
  if (!expected || !/^[a-fA-F0-9]{64}$/.test(expected) ||
      typeof supplied !== "string" || !/^[a-fA-F0-9]{64}$/.test(supplied)) return false;
  let difference = 0;
  for (let index = 0; index < 64; index++) {
    difference |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
  }
  return difference === 0;
}

function countActivityNotices() {
  const kinds = new Map([
    ["VOICE BOXから新しい投稿が届きました", "voice"],
    ["1st EP｜あなたと、これから、これからも｜感想", "ep"],
    ["ARTWORK PROJECT｜制作希望メッセージ", "artwork"],
    ["LISTENER POLL｜好きな曲", "poll"],
  ]);
  const counts = {voice: 0, ep: 0, artwork: 0, poll: 0};
  const subjects = Array.from(kinds.keys(), subject => 'subject:"' + subject + '"').join(" ");
  const query = "from:noreply@formspree.io -in:spam -in:trash -label:activity-sync-exclude {" + subjects + "}";
  const notices = new Set();
  const tokens = new Set();
  let pageToken;
  do {
    const page = Gmail.Users.Messages.list("me", {
      q: query, maxResults: 100, pageToken, fields: "messages(id),nextPageToken",
    });
    for (const result of page.messages || []) {
      const message = Gmail.Users.Messages.get("me", result.id, {
        format: "metadata", metadataHeaders: ["From", "Subject", "Message-ID"],
        fields: "payload(headers),labelIds",
      });
      if ((message.labelIds || []).some(label => label === "SPAM" || label === "TRASH")) continue;
      const headers = new Map(message.payload.headers.map(header => [header.name.toLowerCase(), header.value]));
      const from = headers.get("from") || "";
      if (!/^(?:[^<>]*<noreply@formspree\.io>|noreply@formspree\.io)\s*$/i.test(from)) continue;
      const kind = kinds.get((headers.get("subject") || "").trim());
      const id = headers.get("message-id")?.trim() || result.id;
      if (!kind || notices.has(id)) continue;
      notices.add(id);
      counts[kind]++;
    }
    pageToken = page.nextPageToken;
    if (tokens.has(pageToken)) throw new Error("Repeated Gmail page token");
    if (pageToken) tokens.add(pageToken);
  } while (pageToken);
  return counts;
}

function activityResponse(result) {
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}
