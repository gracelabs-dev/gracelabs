// Kilimanjaro live updates: Daniel posts from his phone through the Telegram bot, the page reads /api/updates,
// subscribers get one email digest per day (cron) with double opt-in.
//   POST /api/telegram            webhook of the Kili bot (secret header + only KILI_CHAT_ID)
//   GET  /api/updates             visible posts, newest first
//   GET  /kilimanjaro/live/<key>  media from R2 (Range-aware for Safari video)
//   POST /api/subscribe           { email, lang, hp } → confirmation email
//   GET  /api/subscribe/confirm?t=…, GET|POST /api/subscribe/unsub?t=…
export interface KiliEnv {
  DB: D1Database;
  LIVE: R2Bucket;
  SUBSCRIBE_LIMIT: RateLimit;
  NEWS_FROM: string;
  SITE_URL: string;
  RESEND_API_KEY?: string;
  // own bot, separate from the Studio bot that the client portal uses
  KILI_BOT_TOKEN?: string;
  KILI_CHAT_ID?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  DRY_RUN?: string;
}

type Lang = 'de' | 'en' | 'hu';
const LANGS: Lang[] = ['de', 'en', 'hu'];
const MAX_TG_FILE = 20 * 1024 * 1024; // Bot API getFile limit

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const token = () => [...crypto.getRandomValues(new Uint8Array(24))].map(b => b.toString(16).padStart(2, '0')).join('');

export async function kiliRoute(req: Request, env: KiliEnv, ctx: ExecutionContext): Promise<Response | null> {
  const url = new URL(req.url);
  const p = url.pathname;
  if (p === '/api/telegram') return telegram(req, env);
  if (p === '/api/updates') return updates(env);
  if (p.startsWith('/kilimanjaro/live/')) return media(req, env, decodeURIComponent(p.slice('/kilimanjaro/live/'.length)));
  if (p === '/api/subscribe') return subscribe(req, env, ctx);
  if (p === '/api/subscribe/confirm') return confirm(url, env);
  if (p === '/api/subscribe/unsub') return unsub(req, url, env);
  return null;
}

// ---------- Telegram ----------

type TgFile = { file_id: string; file_size?: number; mime_type?: string };
type TgMsg = {
  message_id: number; chat: { id: number }; text?: string; caption?: string; media_group_id?: string;
  photo?: TgFile[]; video?: TgFile & { thumbnail?: TgFile }; document?: TgFile & { thumbnail?: TgFile };
};

function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function telegram(req: Request, env: KiliEnv): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  if (!env.TELEGRAM_WEBHOOK_SECRET || !env.KILI_BOT_TOKEN) return new Response('not configured', { status: 503 });
  if (!same(req.headers.get('x-telegram-bot-api-secret-token') ?? '', env.TELEGRAM_WEBHOOK_SECRET)) return new Response(null, { status: 403 });
  let update: { message?: TgMsg; edited_message?: TgMsg };
  try { update = await req.json(); } catch { return new Response(null, { status: 400 }); }
  const edited = update.edited_message;
  const msg = update.message ?? edited;
  // anything we don't handle still gets 200, otherwise Telegram keeps retrying it
  if (msg && !env.KILI_CHAT_ID) { await reply(env, `Setup: this chat's ID is ${msg.chat.id}`, msg.chat.id); return new Response('ok'); } // first run: tell Daniel the ID to store
  if (!msg || String(msg.chat?.id) !== String(env.KILI_CHAT_ID)) return new Response('ok');
  const say = (text: string) => reply(env, text);

  if (edited) {
    await env.DB.prepare('UPDATE posts SET caption = ? WHERE tg_message_id = ?').bind((msg.caption ?? msg.text ?? '').trim(), msg.message_id).run();
    await say('✏️ Updated.');
    return new Response('ok');
  }

  const text = (msg.text ?? '').trim();
  if (text.startsWith('/')) {
    const cmd = text.split(/[\s@]/)[0].toLowerCase();
    if (cmd === '/undo') {
      const last = await env.DB.prepare('SELECT id, group_id FROM posts WHERE hidden = 0 ORDER BY id DESC LIMIT 1').first<{ id: number; group_id: string | null }>();
      if (!last) await say('Nothing to undo.');
      else {
        // an album is one post on the page, so hide all of it
        if (last.group_id) await env.DB.prepare('UPDATE posts SET hidden = 1 WHERE group_id = ?').bind(last.group_id).run();
        else await env.DB.prepare('UPDATE posts SET hidden = 1 WHERE id = ?').bind(last.id).run();
        await say('↩️ Hidden from the page.');
      }
    } else if (cmd === '/raised') {
      // amount raised so far, shown on the page without a deploy (newer than kilimanjaro.json wins)
      const parts = text.split(/\s+/);
      const arg = parts[1]?.replace(/['’,.]/g, '');
      const name = parts.slice(2).join(' ').trim().slice(0, 40); // optional: donor's name for the flag
      if (!arg) {
        const cur = await raised(env);
        await say(cur ? `Current: CHF ${cur.amount} (set ${new Date(cur.at).toISOString().slice(0, 10)}). Change it with /raised 1500` : 'Not set here yet; the page uses kilimanjaro.json. Set it with /raised 1500');
      } else if (!/^\d{1,7}$/.test(arg)) await say('Send a whole number of CHF, e.g. /raised 1500');
      else {
        const now = Date.now();
        await env.DB.batch([
          env.DB.prepare("INSERT INTO meta (key, value) VALUES ('raised', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(arg),
          env.DB.prepare("INSERT INTO meta (key, value) VALUES ('raised_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(now)),
        ]);
        if (name) await addName(env, name);
        await say(`✅ CHF ${arg} raised${name ? `, 🏳️ ${name} is on the flag` : ''}. The page shows it within a minute.`);
      }
    } else if (cmd === '/name' || cmd === '/unname') {
      const name = text.split(/\s+/).slice(1).join(' ').trim().slice(0, 40);
      if (!name) await say(`Usage: ${cmd} Anna`);
      else if (cmd === '/name') { await addName(env, name); await say(`🏳️ ${name} is on the flag.`); }
      else {
        const list = await names(env), i = list.lastIndexOf(name);
        if (i < 0) await say(`"${name}" isn't among the names added here: ${list.join(', ') || 'none'}. Names in kilimanjaro.json are changed there.`);
        else { list.splice(i, 1); await saveNames(env, list); await say(`Removed ${name} from the flag.`); }
      }
    } else if (cmd === '/list') {
      const { results } = await env.DB.prepare('SELECT id, created_at, type, caption FROM posts WHERE hidden = 0 ORDER BY id DESC LIMIT 10').all<{ id: number; created_at: number; type: string; caption: string }>();
      await say(results.length
        ? results.map(r => `#${r.id} ${new Date(r.created_at).toISOString().slice(5, 16).replace('T', ' ')} ${r.type}: ${(r.caption || '–').slice(0, 50)}`).join('\n')
        : 'No posts yet.');
    } else {
      await say('Send a photo or video with a caption, or plain text. /undo hides the last post, /list shows the latest ones, /raised 1500 sets the amount raised (/raised 1500 Anna also puts Anna on the flag), /name Anna and /unname Anna change the flag.');
    }
    return new Response('ok');
  }

  // a retried webhook must not post twice
  const dup = await env.DB.prepare('SELECT 1 FROM posts WHERE tg_message_id = ?').bind(msg.message_id).first();
  if (dup) return new Response('ok');

  let type: 'text' | 'photo' | 'video' = 'text';
  let file: TgFile | undefined, thumb: TgFile | undefined;
  if (msg.photo?.length) { type = 'photo'; file = msg.photo[msg.photo.length - 1]; }
  else if (msg.video) { type = 'video'; file = msg.video; thumb = msg.video.thumbnail; }
  else if (msg.document?.mime_type?.startsWith('image/')) { type = 'photo'; file = msg.document; }
  else if (msg.document?.mime_type?.startsWith('video/')) { type = 'video'; file = msg.document; thumb = msg.document.thumbnail; }
  else if (!text) { await say('I can only post photos, videos and text.'); return new Response('ok'); }

  if (file && (file.file_size ?? 0) > MAX_TG_FILE) {
    await say(`⚠️ Too big (${Math.round((file.file_size ?? 0) / 1048576)} MB). Telegram lets the bot download max 20 MB: send it again as a normal (compressed) video, or shorter.`);
    return new Response('ok');
  }

  let mediaKey: string | null = null, thumbKey: string | null = null;
  try {
    if (file) mediaKey = await store(env, file, type);
    if (thumb) thumbKey = await store(env, thumb, 'photo').catch(() => null);
  } catch (e) {
    console.error('media download failed', String(e));
    await say('⚠️ Could not download the file. Please send it again.');
    return new Response('ok');
  }

  await env.DB.prepare('INSERT INTO posts (created_at, caption, type, media_key, thumb_key, group_id, tg_message_id) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), (msg.caption ?? msg.text ?? '').trim(), type, mediaKey, thumbKey, msg.media_group_id ?? null, msg.message_id).run();
  // albums arrive as one message per photo: confirm only the first
  const firstOfAlbum = !msg.media_group_id || !(await env.DB.prepare('SELECT 1 FROM posts WHERE group_id = ? AND tg_message_id < ?').bind(msg.media_group_id, msg.message_id).first());
  if (firstOfAlbum) await say(`✅ live: ${env.SITE_URL}/en/kilimanjaro/#updates`);
  return new Response('ok');
}

async function store(env: KiliEnv, f: TgFile, type: string): Promise<string> {
  const api = `https://api.telegram.org/bot${env.KILI_BOT_TOKEN}`;
  const info = await (await fetch(`${api}/getFile?file_id=${encodeURIComponent(f.file_id)}`)).json<{ ok: boolean; result?: { file_path: string } }>();
  if (!info.ok || !info.result) throw new Error('getFile failed');
  const res = await fetch(`https://api.telegram.org/file/bot${env.KILI_BOT_TOKEN}/${info.result.file_path}`);
  if (!res.ok) throw new Error(`download ${res.status}`);
  const ext = (info.result.file_path.split('.').pop() ?? (type === 'video' ? 'mp4' : 'jpg')).toLowerCase();
  const key = `${new Date().toISOString().slice(0, 10)}/${token().slice(0, 16)}.${ext}`;
  const ct = f.mime_type ?? (type === 'video' ? 'video/mp4' : 'image/jpeg');
  await env.LIVE.put(key, await res.arrayBuffer(), { httpMetadata: { contentType: ct } });
  return key;
}

async function reply(env: KiliEnv, text: string, chatId: string | number | undefined = env.KILI_CHAT_ID) {
  if (env.DRY_RUN === '1') { console.log('[dry run] bot would reply:', text); return; }
  if (!env.KILI_BOT_TOKEN || !chatId) return;
  await fetch(`https://api.telegram.org/bot${env.KILI_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
}

// ---------- Feed ----------

type Row = { id: number; created_at: number; caption: string; type: string; media_key: string | null; thumb_key: string | null; group_id: string | null };
export type Post = { id: number; at: number; text: string; media: { type: 'photo' | 'video'; src: string; poster?: string }[] };

async function posts(env: KiliEnv, since = 0, limit = 200): Promise<Post[]> {
  const { results } = await env.DB.prepare('SELECT id, created_at, caption, type, media_key, thumb_key, group_id FROM posts WHERE hidden = 0 AND created_at > ? ORDER BY id DESC LIMIT ?')
    .bind(since, limit).all<Row>();
  const out: Post[] = [];
  const groups = new Map<string, Post>();
  // rows come newest first; an album collects its photos in sending order
  for (const r of [...results].reverse()) {
    const m = r.media_key ? { type: r.type as 'photo' | 'video', src: `/kilimanjaro/live/${r.media_key}`, ...(r.thumb_key ? { poster: `/kilimanjaro/live/${r.thumb_key}` } : {}) } : null;
    const g = r.group_id ? groups.get(r.group_id) : undefined;
    if (g) { if (m) g.media.push(m); if (!g.text && r.caption) g.text = r.caption; continue; }
    const p: Post = { id: r.id, at: r.created_at, text: r.caption, media: m ? [m] : [] };
    if (r.group_id) groups.set(r.group_id, p);
    out.push(p);
  }
  return out.reverse();
}

async function raised(env: KiliEnv): Promise<{ amount: number; at: number } | null> {
  const { results } = await env.DB.prepare("SELECT key, value FROM meta WHERE key IN ('raised', 'raised_at')").all<{ key: string; value: string }>();
  const m = Object.fromEntries(results.map(r => [r.key, r.value]));
  return m.raised ? { amount: Number(m.raised), at: Number(m.raised_at) } : null;
}

// names added through the bot; shown on the flag after the ones in kilimanjaro.json
async function names(env: KiliEnv): Promise<string[]> {
  const v = (await env.DB.prepare("SELECT value FROM meta WHERE key = 'names'").first<{ value: string }>())?.value;
  return v ? JSON.parse(v) : [];
}
async function saveNames(env: KiliEnv, list: string[]) {
  await env.DB.prepare("INSERT INTO meta (key, value) VALUES ('names', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(list)).run();
}
async function addName(env: KiliEnv, name: string) { await saveNames(env, [...await names(env), name]); }

async function updates(env: KiliEnv): Promise<Response> {
  return json({ posts: await posts(env), raised: await raised(env), names: await names(env) }, 200, { 'Cache-Control': 'public, max-age=60' });
}

async function media(req: Request, env: KiliEnv, key: string): Promise<Response> {
  if (!/^[\w./-]+$/.test(key) || key.includes('..')) return new Response(null, { status: 404 });
  const range = req.headers.get('range');
  const obj = await env.LIVE.get(key, range ? { range: req.headers } : {});
  if (!obj) return new Response(null, { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('Cache-Control', 'public, max-age=31536000, immutable');
  h.set('Accept-Ranges', 'bytes');
  h.set('ETag', obj.httpEtag);
  const body = 'body' in obj ? (obj as R2ObjectBody).body : null;
  const r = obj.range as { offset?: number; length?: number } | undefined;
  if (range && r && r.length !== undefined) {
    const start = r.offset ?? 0;
    h.set('Content-Range', `bytes ${start}-${start + r.length - 1}/${obj.size}`);
    h.set('Content-Length', String(r.length));
    return new Response(req.method === 'HEAD' ? null : body, { status: 206, headers: h });
  }
  h.set('Content-Length', String(obj.size));
  return new Response(req.method === 'HEAD' ? null : body, { headers: h });
}

// ---------- Subscribe ----------

const MAIL: Record<Lang, {
  cSubj: string; cBody: (link: string) => string; dSubj: string; dIntro: string; video: string; open: string; unsub: string;
}> = {
  de: {
    cSubj: 'Bitte bestätige: Kilimandscharo-Updates',
    cBody: l => `Hallo<br><br>du möchtest Updates von meinem Aufstieg auf den Kilimandscharo bekommen. Bitte bestätige das mit einem Klick:<br><br><a href="${l}">Ja, ich möchte die Updates</a><br><br>Du bekommst höchstens eine E-Mail pro Tag, nur an Tagen mit Neuigkeiten. Wenn du dich nicht angemeldet hast, ignoriere diese E-Mail einfach.<br><br>Daniel`,
    dSubj: 'Kilimandscharo: Neues von Daniel', dIntro: 'Das ist heute passiert:', video: 'Video ansehen', open: 'Alle Updates auf der Seite',
    unsub: 'Keine Updates mehr? Hier abmelden',
  },
  en: {
    cSubj: 'Please confirm: Kilimanjaro updates',
    cBody: l => `Hi,<br><br>you asked for updates from my Kilimanjaro climb. Please confirm with one click:<br><br><a href="${l}">Yes, send me the updates</a><br><br>You'll get at most one email a day, only on days with news. If you didn't sign up, just ignore this email.<br><br>Daniel`,
    dSubj: 'Kilimanjaro: news from Daniel', dIntro: 'This is what happened today:', video: 'Watch the video', open: 'All updates on the page',
    unsub: 'No more updates? Unsubscribe here',
  },
  hu: {
    cSubj: 'Kérlek, erősítsd meg: Kilimandzsáró hírek',
    cBody: l => `Szia!<br><br>Hírt szeretnél kapni a kilimandzsárói mászásomról. Kérlek, erősítsd meg egy kattintással:<br><br><a href="${l}">Igen, kérem a híreket</a><br><br>Legfeljebb napi egy e-mailt kapsz, csak azokon a napokon, amikor van újdonság. Ha nem te iratkoztál fel, egyszerűen hagyd figyelmen kívül ezt a levelet.<br><br>Dani`,
    dSubj: 'Kilimandzsáró: hírek Danitól', dIntro: 'Ez történt ma:', video: 'Nézd meg a videót', open: 'Az összes hír az oldalon',
    unsub: 'Nem kérsz több hírt? Itt leiratkozhatsz',
  },
};

const EMAIL_RE = /^[^\s@,;<>"]{1,64}@[^\s@,;<>"]{1,190}\.[a-z]{2,}$/i;

async function subscribe(req: Request, env: KiliEnv, ctx: ExecutionContext): Promise<Response> {
  if (req.method !== 'POST') return json({ ok: false }, 405, { Allow: 'POST' });
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(req.url).origin) return json({ ok: false, error: 'origin' }, 403);
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return json({ ok: false, error: 'bad' }, 415);
  if (Number(req.headers.get('content-length') ?? 0) > 2_000) return json({ ok: false, error: 'bad' }, 413);
  const ip = req.headers.get('cf-connecting-ip') ?? 'local';
  if (!(await env.SUBSCRIBE_LIMIT.limit({ key: ip })).success) return json({ ok: false, error: 'rate' }, 429);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'bad' }, 400); }
  if (!body || typeof body !== 'object') return json({ ok: false, error: 'bad' }, 400);
  if (String(body.hp ?? '').trim()) return json({ ok: true }); // honeypot
  const email = String(body.email ?? '').trim().toLowerCase();
  const lang: Lang = LANGS.includes(body.lang as Lang) ? body.lang as Lang : 'en';
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'email' }, 400);

  const now = Date.now();
  const row = await env.DB.prepare('SELECT token, confirmed_at, mailed_at FROM subscribers WHERE email = ?').bind(email).first<{ token: string; confirmed_at: number | null; mailed_at: number | null }>();
  // same answer whether or not the address is known, so the form can't be used to look up subscribers
  if (row?.confirmed_at) return json({ ok: true });
  // at most one confirmation email per address every 10 minutes
  if (row?.mailed_at && now - row.mailed_at < 10 * 60_000) return json({ ok: true });
  const t = row?.token ?? token();
  await env.DB.prepare(`INSERT INTO subscribers (email, lang, token, created_at, mailed_at) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(email) DO UPDATE SET lang = excluded.lang, mailed_at = excluded.mailed_at`).bind(email, lang, t, now, now).run();

  const link = `${env.SITE_URL}/api/subscribe/confirm?t=${t}`;
  const m = MAIL[lang];
  ctx.waitUntil(send(env, [{
    from: env.NEWS_FROM, to: [email], subject: m.cSubj,
    html: wrap(m.cBody(link), ''),
  }]));
  return json({ ok: true });
}

async function confirm(url: URL, env: KiliEnv): Promise<Response> {
  const t = url.searchParams.get('t') ?? '';
  const row = /^[0-9a-f]{48}$/.test(t)
    ? await env.DB.prepare('SELECT lang FROM subscribers WHERE token = ?').bind(t).first<{ lang: Lang }>()
    : null;
  if (!row) return Response.redirect(`${url.origin}/en/kilimanjaro/?sub=bad#updates`, 303);
  await env.DB.prepare('UPDATE subscribers SET confirmed_at = COALESCE(confirmed_at, ?) WHERE token = ?').bind(Date.now(), t).run();
  return Response.redirect(`${url.origin}/${row.lang}/kilimanjaro/?sub=ok#updates`, 303);
}

// GET from the email link, POST from the mail app's one-click unsubscribe (List-Unsubscribe-Post)
async function unsub(req: Request, url: URL, env: KiliEnv): Promise<Response> {
  const t = url.searchParams.get('t') ?? '';
  const row = /^[0-9a-f]{48}$/.test(t)
    ? await env.DB.prepare('SELECT lang FROM subscribers WHERE token = ?').bind(t).first<{ lang: Lang }>()
    : null;
  if (row) await env.DB.prepare('DELETE FROM subscribers WHERE token = ?').bind(t).run();
  if (req.method === 'POST') return new Response('ok');
  return Response.redirect(`${url.origin}/${row?.lang ?? 'en'}/kilimanjaro/?sub=bye#updates`, 303);
}

// ---------- Daily digest (cron) ----------

export async function digest(env: KiliEnv): Promise<void> {
  const last = Number((await env.DB.prepare("SELECT value FROM meta WHERE key = 'last_digest'").first<{ value: string }>())?.value ?? 0);
  const now = Date.now();
  const news = (await posts(env, last)).reverse(); // oldest first reads like a diary
  if (!news.length) { console.log('digest: nothing new'); return; }
  const { results: subs } = await env.DB.prepare('SELECT email, lang, token FROM subscribers WHERE confirmed_at IS NOT NULL').all<{ email: string; lang: Lang; token: string }>();
  const site = env.SITE_URL;
  const emails = subs.map(s => {
    const m = MAIL[s.lang] ?? MAIL.en;
    const page = `${site}/${s.lang}/kilimanjaro/#updates`;
    const items = news.map(p => {
      const time = new Date(p.at).toLocaleTimeString({ de: 'de-CH', en: 'en-GB', hu: 'hu-HU' }[s.lang], { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dar_es_Salaam' });
      const pics = p.media.map(x => x.type === 'photo'
        ? `<a href="${page}"><img src="${site}${x.src}" alt="" width="520" style="display:block;width:100%;max-width:520px;height:auto;border-radius:10px;margin:10px 0"></a>`
        : `<a href="${page}">${x.poster ? `<img src="${site}${x.poster}" alt="" width="520" style="display:block;width:100%;max-width:520px;height:auto;border-radius:10px;margin:10px 0 4px">` : ''}▶ ${m.video}</a>`).join('');
      return `<p style="margin:22px 0 4px;color:#b56a12;font-size:13px;font-weight:600">${time} (Tanzania)</p>${p.text ? `<p style="margin:0;white-space:pre-line">${esc(p.text)}</p>` : ''}${pics}`;
    }).join('');
    const unsubUrl = `${site}/api/subscribe/unsub?t=${s.token}`;
    return {
      from: env.NEWS_FROM, to: [s.email], subject: m.dSubj,
      html: wrap(`<p>${m.dIntro}</p>${items}<p style="margin-top:26px"><a href="${page}">${m.open}</a></p>`, `<a href="${unsubUrl}" style="color:#8a8178">${m.unsub}</a>`),
      headers: { 'List-Unsubscribe': `<${unsubUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
    };
  });
  for (let i = 0; i < emails.length; i += 100) await send(env, emails.slice(i, i + 100));
  // only move the marker once everything went out; a failed run is repeated the next day
  await env.DB.prepare("INSERT INTO meta (key, value) VALUES ('last_digest', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(now)).run();
  console.log(`digest: ${news.length} posts to ${emails.length} subscribers`);
}

const wrap = (inner: string, foot: string) =>
  `<div style="font:16px/1.55 -apple-system,Segoe UI,Roboto,sans-serif;color:#2b2622;max-width:560px;margin:0 auto;padding:20px">${inner}${foot ? `<p style="margin-top:34px;font-size:13px">${foot}</p>` : ''}</div>`;

type Mail = { from: string; to: string[]; subject: string; html: string; headers?: Record<string, string> };
async function send(env: KiliEnv, batch: Mail[]): Promise<void> {
  if (!batch.length) return;
  if (env.DRY_RUN === '1') {
    for (const b of batch) console.log('[dry run] would email', b.to.join(','), '|', b.subject, '|', b.html.match(/href="([^"]+)"/g)?.join(' '));
    return;
  }
  if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY missing');
  const res = await fetch(batch.length === 1 ? 'https://api.resend.com/emails' : 'https://api.resend.com/emails/batch', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(batch.length === 1 ? batch[0] : batch),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}
