// Sketch Order — DB-20 template likes through the API only.
// POST /api/template-like { slug, visitorId, liked }
//
// The anon-callable toggle_template_like RPC let anyone inflate
// likes with arbitrary slugs/visitor ids, unlimited. Pass B SQL
// revokes anon/authenticated EXECUTE; this handler is the only
// door: same-origin, rate-limited (separate IP + identity buckets,
// F2), slug must exist in template_likes_stats (seeded catalog —
// arbitrary slugs mint nothing), and the stored visitor identity
// is a server-side hash bound to IP + UA + visitorId, so rotating
// the client visitorId alone cannot mint fresh likers.
import { createHash } from 'node:crypto';
import {
  envNotConfiguredBody,
  header,
  isSameOrigin,
  parseBody,
  str,
  supabaseRest,
  supabaseServiceConfig,
  type ApiRequest,
  type ApiResponse,
} from '../server.ts';
import { clientIp, enforceRateLimit, safeApiError } from '../rate-limit.ts';

export default async function handler(
  req: ApiRequest,
  res: ApiResponse,
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  try {
    if (!isSameOrigin(req)) {
      res.status(403).json({
        ok: false,
        errorCode: 'cross_origin',
        messageAr: 'طلب من مصدر غير مسموح.',
      });
      return;
    }
    if (req.method !== 'POST') {
      res.status(405).json({
        ok: false,
        errorCode: 'method_not_allowed',
        messageAr: 'طريقة الطلب مش مدعومة.',
      });
      return;
    }
    const cfg = supabaseServiceConfig();
    if (!cfg) {
      res.status(503).json(envNotConfiguredBody());
      return;
    }
    const body = parseBody(req);
    const slug = str(body?.slug, 120).toLowerCase();
    const visitorId = str(body?.visitorId, 128);
    const liked = body?.liked;
    if (
      !/^[a-z0-9][a-z0-9-]{0,119}$/.test(slug) ||
      visitorId.length < 8 ||
      typeof liked !== 'boolean'
    ) {
      res.status(400).json({
        ok: false,
        errorCode: 'validation',
        messageAr: 'بيانات الإعجاب مش سليمة.',
      });
      return;
    }
    if (
      !(await enforceRateLimit(req, res, {
        bucket: 'template-like',
        limit: 30,
        windowSec: 600,
        identity: visitorId,
      }))
    ) {
      return;
    }
    // Catalog gate: only seeded template slugs exist in stats.
    const stats = await supabaseRest(
      cfg,
      `template_likes_stats?slug=eq.${encodeURIComponent(slug)}&select=slug&limit=1`,
      {},
      5000,
    );
    if (!stats.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'likes_unavailable',
        messageAr: 'الإعجاب مش متاح دلوقتي — حاول تاني.',
      });
      return;
    }
    if (!Array.isArray(stats.data) || stats.data.length === 0) {
      res.status(404).json({
        ok: false,
        errorCode: 'template_not_found',
        messageAr: 'القالب ده مش موجود.',
      });
      return;
    }
    const boundVisitor = `v-${createHash('sha256')
      .update(
        `${clientIp(req)}|${header(req, 'user-agent').slice(0, 200)}|${visitorId}`,
      )
      .digest('hex')
      .slice(0, 48)}`;
    const rpc = await supabaseRest(
      cfg,
      'rpc/toggle_template_like',
      {
        method: 'POST',
        body: JSON.stringify({
          p_slug: slug,
          p_visitor_id: boundVisitor,
          p_liked: liked,
        }),
      },
      5000,
    );
    if (!rpc.ok) {
      res.status(502).json({
        ok: false,
        errorCode: 'likes_unavailable',
        messageAr: 'الإعجاب مش متاح دلوقتي — حاول تاني.',
      });
      return;
    }
    const row = (Array.isArray(rpc.data) ? rpc.data[0] : rpc.data) as
      | Record<string, unknown>
      | null;
    res.status(200).json({
      ok: true,
      liked: row?.liked === true,
      baseLikes: Number(row?.base_likes ?? 0),
      realLikes: Number(row?.real_likes ?? 0),
      totalLikes: Number(row?.total_likes ?? 0),
    });
  } catch (err) {
    safeApiError(err, res, { scope: 'template-like', status: 502 });
  }
}
