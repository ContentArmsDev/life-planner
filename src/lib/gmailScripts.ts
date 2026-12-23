/** The two scripts to paste into Google Apps Script, filled in with where to call and the code that identifies them. */

interface Fill {
  url: string;
  token: string;
  address: string;
}

const START = `// Run this once. It asks for permission, then repeats by itself.
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('run').timeBased().everyMinutes(EVERY).create();
  run();
}

function call(data) {
  data.token = CODE;
  var res = UrlFetchApp.fetch(PLANNER, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify(data), muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('Life Planner answered ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 200));
  }
  return JSON.parse(res.getContentText());
}
`;

const head = (what: string, { url, token }: Fill, every: number) =>
  `// Life Planner: ${what}\n// Keep this private. The code below lets a script read and update your planner's email.\nvar PLANNER = ${JSON.stringify(url)};\nvar CODE = ${JSON.stringify(token)};\nvar EVERY = ${every};\n`;

export const senderScript = (fill: Fill) => `${head('sends you email from Clawd’s Gmail account', fill, 15)}// The only address this script ever writes to.
var TO = ${JSON.stringify(fill.address)};

${START}
function run() {
  var memory = PropertiesService.getScriptProperties();
  call({ action: 'outbox' }).emails.forEach(function (mail) {
    // Remembered here too, so a lost connection can't make the same email go out twice.
    if (memory.getProperty(mail.kind) !== mail.day) {
      MailApp.sendEmail({ to: TO, subject: mail.subject, body: mail.text, htmlBody: mail.html, name: 'Clawd' });
      memory.setProperty(mail.kind, mail.day);
    }
    call({ action: 'sent', kind: mail.kind, day: mail.day });
  });
}

// Run this to check that email arrives.
function sendTest() {
  MailApp.sendEmail({ to: TO, subject: 'Clawd can email you', body: 'It works. Your itinerary will come when you wake up.', name: 'Clawd' });
}
`;

export const readerScript = (fill: Fill) => `${head('reads new mail in your own Gmail account. It can’t send, change or delete anything', fill, 30)}
${START}
function run() {
  var memory = PropertiesService.getScriptProperties();
  var since = Number(memory.getProperty('since')) || Date.now() - 24 * 60 * 60 * 1000;
  var found = Gmail.Users.Messages.list('me', {
    q: 'in:inbox -category:promotions -category:social after:' + Math.floor(since / 1000), maxResults: 100
  }).messages || [];
  // Gmail lists the newest first. The oldest go first here, so nothing is missed on a busy day.
  var batch = found.reverse().slice(0, 15).map(function (m) {
    var mail = Gmail.Users.Messages.get('me', m.id, { format: 'full' });
    return {
      id: mail.id, from: header(mail, 'From'), subject: header(mail, 'Subject'),
      date: new Date(Number(mail.internalDate)).toISOString(), body: (words(mail.payload) || mail.snippet || '').slice(0, 800)
    };
  });
  call({ action: 'inbox', emails: batch });
  if (batch.length) memory.setProperty('since', String(Date.parse(batch[batch.length - 1].date) + (found.length > 15 ? 0 : 1000)));
}

function header(mail, name) {
  var match = (mail.payload.headers || []).filter(function (h) { return h.name.toLowerCase() === name.toLowerCase(); })[0];
  return match ? match.value : '';
}

// The plain text of an email, or its web page version with the tags taken out.
function words(part) {
  return find(part, 'text/plain') ||
    find(part, 'text/html').replace(/<(style|script)[\\s\\S]*?<\\/\\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\\s+/g, ' ').trim();
}

function find(part, type) {
  if (part.mimeType === type && part.body && part.body.data) {
    var data = part.body.data;
    return Utilities.newBlob(typeof data === 'string' ? Utilities.base64DecodeWebSafe(data) : data).getDataAsString();
  }
  return (part.parts || []).reduce(function (text, p) { return text || find(p, type); }, '');
}
`;

const manifest = (scope: string, extra: object = {}) => JSON.stringify({
  timeZone: 'Etc/GMT',
  exceptionLogging: 'STACKDRIVER',
  runtimeVersion: 'V8',
  oauthScopes: [scope, 'script.external_request', 'script.scriptapp'].map((s) => `https://www.googleapis.com/auth/${s}`),
  ...extra,
}, null, 2);

/** These limit what each script is allowed to do in the account. */
export const senderManifest = manifest('script.send_mail');
export const readerManifest = manifest('gmail.readonly', {
  dependencies: { enabledAdvancedServices: [{ userSymbol: 'Gmail', serviceId: 'gmail', version: 'v1' }] },
});

export function newToken(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
