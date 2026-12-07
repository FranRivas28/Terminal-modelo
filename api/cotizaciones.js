// Función de Vercel: precios en vivo. Primero Yahoo (sin clave y sin límite de 60 consultas por minuto);
// si Yahoo no trae una acción, se pide a Finnhub (clave en la variable FINNHUB_API_KEY del proyecto).
// Antes era solo Finnhub: con varios visitantes pasaba el límite y la mitad de las acciones quedaban
// con el precio viejo de la página, y para acciones recién salidas a bolsa (ANT) daba mal el cierre anterior.
async function yahoo(t) {
  const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t.replace(".", "-"))}?range=5d&interval=1d`,
    { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!r.ok) return null;
  const j = (await r.json()).chart.result[0], m = j.meta, c = j.indicators.quote[0].close, ts = j.timestamp || [];
  const p = m.regularMarketPrice;
  // cierre anterior = la vela diaria anterior a la del día del último precio
  let i = ts.length - 1; while (i >= 0 && (ts[i] > m.regularMarketTime || c[i] == null)) i--;
  let k = i - 1; while (k >= 0 && c[k] == null) k--;
  const pc = k >= 0 ? c[k] : m.chartPreviousClose;
  return p && pc ? { p: Math.round(p * 1000) / 1000, pc: Math.round(pc * 1000) / 1000, t: m.regularMarketTime } : null;
}
async function finnhub(t, key) {
  const r = await fetch(`https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(t)}&token=${key}`);
  if (!r.ok) return null;
  const q = await r.json();
  return q.c ? { p: q.c, pc: q.pc, t: q.t } : null;
}
export default async function handler(req, res) {
  const key = process.env.FINNHUB_API_KEY;
  const tickers = String(req.query.t || "").split(",").filter(t => /^[A-Z.\-]{1,10}$/.test(t)).slice(0, 40);
  const out = {};
  await Promise.all(tickers.map(async t => {
    try { const q = await yahoo(t); if (q) { out[t] = q; return; } } catch (e) { /* sigue con Finnhub */ }
    try { if (key) { const q = await finnhub(t, key); if (q) out[t] = q; } } catch (e) { /* una acción que falla no frena al resto */ }
  }));
  // Vercel guarda la respuesta 30 s: muchos visitantes no le piden a la fuente en cada visita.
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
  res.status(200).json(out);
}
