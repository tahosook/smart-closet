import {
  type AccessAuthEnv,
  authenticateAccessRequest,
  clearJwksCache,
  hasRequiredAccessEnv,
  jsonError,
  jsonResponse,
} from '../_lib/accessAuth';

export { clearJwksCache };

interface Env extends AccessAuthEnv {
  GAS_WEB_APP_URL?: string;
  GAS_SECRET_TOKEN?: string;
}

interface PagesContext {
  request: Request;
  env: Env;
  fetchFn?: typeof fetch;
  nowMs?: number;
}

export const onRequestGet = async (context: PagesContext): Promise<Response> => {
  const { request, env } = context;
  const fetchImpl = context.fetchFn ?? globalThis.fetch;
  const nowMs = context.nowMs ?? Date.now();

  // 1. Production 環境変数の存在・形式確認 (Fail-Closed)
  // Preview 環境など Secret が未登録の環境では 404 を返し、手入力へフォールバックさせる
  const webAppUrl = env.GAS_WEB_APP_URL?.trim() || '';
  const secretToken = env.GAS_SECRET_TOKEN?.trim() || '';

  if (
    !webAppUrl ||
    !webAppUrl.startsWith('https://script.google.com/') ||
    !secretToken ||
    !hasRequiredAccessEnv(env)
  ) {
    return jsonError(404, 'Bootstrap configuration is not enabled in this environment');
  }

  // 2. Cloudflare Access JWT の RS256 署名検証・クレーム検証・ヘッダー整合・ALLOWED_EMAILS 照合
  const authResult = await authenticateAccessRequest({
    request,
    env,
    fetchImpl,
    nowMs,
  });

  if (!authResult.ok) {
    return jsonError(authResult.status, authResult.error);
  }

  return jsonResponse(
    {
      ok: true,
      webAppUrl,
      secretToken,
      userEmail: authResult.email,
    },
    200
  );
};
