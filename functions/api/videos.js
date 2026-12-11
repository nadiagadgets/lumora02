// Cloudflare Pages Function: /api/videos (Supabase database)
const reply = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function db(env, query = "", options = {}) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new Error("Supabase সেটিংস বাকি আছে");
  }

  const key = env.SUPABASE_SECRET_KEY;
  const headers = {
    apikey: key,
    "Content-Type": "application/json",
  };
  // Legacy service_role keys are JWTs and also need Authorization.
  if (key.startsWith("eyJ")) headers.Authorization = `Bearer ${key}`;

  const response = await fetch(
  const baseUrl = env.SUPABASE_URL.endsWith("/") ? env.SUPABASE_URL.slice(0, -1) : env.SUPABASE_URL;
    `${baseUrl}/rest/v1/videos${query}`,
    { ...options, headers: { ...headers, ...options.headers } }
  );

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Supabase error ${response.status}${detail ? ": " + detail.slice(0, 300) : ""}`);
  }
  return response;
}

// Supabase uses video_url; the website UI expects the property "url".
async function list(env) {
  const rows = await (await db(
    env,
    "?select=id,title,video_url&order=created_at.desc"
  )).json();

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    url: row.video_url,
  }));
}

export async function onRequestGet({ env }) {
  try {
    return reply(await list(env));
  } catch (error) {
    return reply({ error: error.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const { ADMIN_EMAIL, ADMIN_PASSWORD } = env;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    return reply({ error: "Cloudflare-এ সেটিংস বাকি আছে" }, 500);
  }

  const body = await request.json().catch(() => null);
  if (
    String(body?.email || "").toLowerCase() !== ADMIN_EMAIL.toLowerCase() ||
    body?.password !== ADMIN_PASSWORD
  ) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return reply({ error: "Gmail বা পাসওয়ার্ড ভুল" }, 401);
  }

  try {
    if (body.action === "add") {
      const title = String(body.title || "").trim();
      const url = String(body.url || "").trim();

      if (!title || !url.startsWith("https://")) {
        return reply({ error: "নাম ও সঠিক https লিংক দিন" }, 400);
      }

      await db(env, "", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ title, video_url: url }),
      });
    } else if (body.action === "delete") {
      const id = String(body.id || "");
      // The videos table uses UUID IDs, not integer IDs.
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
        return reply({ error: "ভুল ভিডিও আইডি" }, 400);
      }

      await db(env, `?id=eq.${id}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
    } else {
      return reply({ error: "অজানা অনুরোধ" }, 400);
    }

    return reply({ videos: await list(env) });
  } catch (error) {
    return reply({ error: error.message }, 502);
  }
}
