// Mantém o projeto Supabase ativo: o plano gratuito pausa o projeto depois de
// alguns dias sem atividade no banco. O cron do Vercel (ver vercel.json) chama
// esta rota uma vez por dia e ela faz uma consulta leve no Postgres.
//
// Com RLS ligado a chave anon recebe lista vazia, mas a query roda no banco
// do mesmo jeito, e é isso que conta como atividade.

export async function GET(request) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get('authorization') !== `Bearer ${secret}`) {
    return json({ ok: false, error: 'unauthorized' }, 401)
  }

  const url = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key =
    process.env.VITE_SUPABASE_ANON_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY

  if (!url || !key) {
    return json({ ok: false, error: 'Supabase URL/chave não configuradas' }, 500)
  }

  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/exercises?select=id&limit=1`, {
      headers: { apikey: key },
      cache: 'no-store',
    })

    if (!res.ok) {
      const body = await res.text()
      return json({ ok: false, status: res.status, error: body.slice(0, 300) }, 502)
    }

    return json({ ok: true, status: res.status, at: new Date().toISOString() })
  } catch (err) {
    return json({ ok: false, error: String(err) }, 502)
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}
