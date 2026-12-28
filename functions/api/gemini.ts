import {
  type AccessAuthEnv,
  authenticateAccessRequest,
  hasRequiredAccessEnv,
  jsonError,
  jsonResponse,
} from '../_lib/accessAuth';

export type GeminiTask = 'shopping_consultation' | 'single_registration';

export type GeminiErrorCode =
  | 'unconfigured'
  | 'unauthorized'
  | 'quota_exceeded'
  | 'upstream_unavailable'
  | 'invalid_request'
  | 'invalid_response';

export interface GeminiEnv extends AccessAuthEnv {
  /**
   * Google AI Studio (Cloud Billing 未紐付けの Free Tier 専用プロジェクト) 発行の API キー
   * ※ Production Secret のみ登録。Preview 環境では未登録 (Fail-Closed 404)。
   */
  GEMINI_API_KEY?: string;
  /**
   * 使用する無料枠モデル ID（例: "gemini-helium" / "gemini-2.5-flash" 等）
   * ※ Production 環境のみ登録。クライアントからのモデル指定は受け付けない。
   */
  GEMINI_MODEL?: string;
  /**
   * 許可モデル追加リスト（任意・カンマ区切り）。
   * プレビューモデルの ID 変更・廃止時にコード変更なしで追従するための環境変数。
   */
  GEMINI_ALLOWED_MODELS?: string;
}

export interface GeminiPagesContext {
  request: Request;
  env: GeminiEnv;
  fetchFn?: typeof fetch;
  nowMs?: number;
  timeoutMs?: number;
}

interface ParsedTurn {
  role: 'user' | 'model';
  text: string;
}

interface ParsedRequestPayload {
  task: GeminiTask;
  contents: ParsedTurn[];
  image?: {
    mimeType: 'image/jpeg';
    base64Data: string;
  };
}

export const ALLOWED_GEMINI_MODELS = new Set<string>([
  'gemini-helium',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-3.1-flash-lite-preview',
]);

export const MAX_REQUEST_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_IMAGE_BASE64_CHARS = 1_500_000; // 約 1.1 MB バイナリ相当
export const MAX_CONSULTATION_TURNS = 12; // 最大 6 往復
export const MAX_TEXT_CHARS_PER_TURN = 60_000;
export const MAX_OUTPUT_TOKENS_CONSULTATION = 2048;
export const MAX_OUTPUT_TOKENS_SINGLE_REGISTRATION = 2048;
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 50_000;

const MODEL_ID_PATTERN = /^gemini-[a-z0-9][a-z0-9.-]{0,62}$/;
const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const FORBIDDEN_REQUEST_KEYS = [
  'tools',
  'toolConfig',
  'model',
  'generationConfig',
  'safetySettings',
  'systemInstruction',
  'apiKey',
];
const ABNORMAL_FINISH_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'MAX_TOKENS',
]);

const GEMINI_API_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

function geminiError(status: number, code: GeminiErrorCode, error: string): Response {
  return jsonError(status, error, { code });
}

function resolveConfiguredGeminiEnv(
  env: GeminiEnv
):
  | { ok: true; apiKey: string; model: string }
  | { ok: false; status: 404 | 503; error: string } {
  const model = env.GEMINI_MODEL?.trim() || '';
  if (!model || !hasRequiredAccessEnv(env) || !MODEL_ID_PATTERN.test(model)) {
    return {
      ok: false,
      status: 404,
      error: 'Gemini proxy is not enabled in this environment',
    };
  }

  const allowedModels = new Set<string>(ALLOWED_GEMINI_MODELS);
  const extraModelsRaw = env.GEMINI_ALLOWED_MODELS?.trim() || '';
  if (extraModelsRaw) {
    for (const part of extraModelsRaw.split(',')) {
      const candidate = part.trim();
      if (candidate && MODEL_ID_PATTERN.test(candidate)) {
        allowedModels.add(candidate);
      }
    }
  }

  if (!allowedModels.has(model)) {
    return {
      ok: false,
      status: 404,
      error: 'Gemini proxy is not enabled in this environment',
    };
  }

  const apiKey = env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      error: 'GEMINI_API_KEY is not configured in this environment',
    };
  }

  return { ok: true, apiKey, model };
}

async function readRequestBodyWithLimit(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413; error: string }> {
  const body = request.body;
  if (!body) {
    return { ok: false, status: 400, error: 'Request body is required' };
  }

  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let totalBytes = 0;
  const textChunks: string[] = [];

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413, error: 'Request payload exceeds size limit' };
      }

      textChunks.push(decoder.decode(value, { stream: true }));
    }
    textChunks.push(decoder.decode());
  } catch {
    await reader.cancel().catch(() => {});
    return { ok: false, status: 400, error: 'Failed to read request body' };
  } finally {
    reader.releaseLock();
  }

  return { ok: true, text: textChunks.join('') };
}

function mapAuthErrorCode(status: number): GeminiErrorCode {
  if (status === 404) return 'unconfigured';
  if (status === 503) return 'upstream_unavailable';
  return 'unauthorized';
}

function isJsonContentType(request: Request): boolean {
  const raw = request.headers.get('Content-Type')?.trim() || '';
  if (!raw) return false;
  const mediaType = raw.split(';')[0]?.trim().toLowerCase() || '';
  return mediaType === 'application/json';
}

function validateAndParseRequestBody(
  parsed: unknown
): { ok: true; value: ParsedRequestPayload } | { ok: false; status: number; error: string } {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: 'Invalid request body: expected JSON object' };
  }

  const record = parsed as Record<string, unknown>;

  for (const forbiddenKey of FORBIDDEN_REQUEST_KEYS) {
    if (record[forbiddenKey] !== undefined) {
      return {
        ok: false,
        status: 400,
        error: `Forbidden request field: ${forbiddenKey}`,
      };
    }
  }

  const task = record.task;
  if (task !== 'shopping_consultation' && task !== 'single_registration') {
    return {
      ok: false,
      status: 400,
      error: 'Invalid task: must be "shopping_consultation" or "single_registration"',
    };
  }

  if (!Array.isArray(record.contents) || record.contents.length === 0) {
    return { ok: false, status: 400, error: 'Invalid contents: non-empty array required' };
  }

  if (task === 'single_registration' && record.contents.length !== 1) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid contents: single_registration requires exactly 1 turn',
    };
  }

  if (task === 'shopping_consultation' && record.contents.length > MAX_CONSULTATION_TURNS) {
    return {
      ok: false,
      status: 400,
      error: `Invalid contents: maximum ${MAX_CONSULTATION_TURNS} messages exceeded`,
    };
  }

  const contents: ParsedTurn[] = [];
  for (let i = 0; i < record.contents.length; i++) {
    const rawTurn = record.contents[i];
    if (rawTurn === null || typeof rawTurn !== 'object' || Array.isArray(rawTurn)) {
      return { ok: false, status: 400, error: `Invalid contents[${i}]: expected object` };
    }
    const turn = rawTurn as Record<string, unknown>;
    const role = turn.role;
    const text = turn.text;

    if (role !== 'user' && role !== 'model') {
      return { ok: false, status: 400, error: `Invalid contents[${i}].role` };
    }
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, status: 400, error: `Invalid contents[${i}].text: non-empty string required` };
    }
    if (text.length > MAX_TEXT_CHARS_PER_TURN) {
      return { ok: false, status: 413, error: `contents[${i}].text exceeds length limit` };
    }

    contents.push({ role, text });
  }

  if (contents[0].role !== 'user' || contents[contents.length - 1].role !== 'user') {
    return {
      ok: false,
      status: 400,
      error: 'Invalid contents: conversation must start and end with role "user"',
    };
  }

  const rawImage = record.image;

  if (task === 'shopping_consultation') {
    if (rawImage !== undefined && rawImage !== null) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid request: image is not permitted for shopping_consultation',
      };
    }
    return { ok: true, value: { task, contents } };
  }

  // single_registration: image は必須 (image/jpeg の純粋 Base64 のみ)
  if (rawImage === undefined || rawImage === null || typeof rawImage !== 'object' || Array.isArray(rawImage)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid request: image is required for single_registration',
    };
  }

  const imageObj = rawImage as Record<string, unknown>;
  if (imageObj.mimeType !== 'image/jpeg') {
    return {
      ok: false,
      status: 400,
      error: 'Invalid image.mimeType: only "image/jpeg" is allowed',
    };
  }

  const base64Data = imageObj.base64Data;
  if (typeof base64Data !== 'string' || !base64Data.trim()) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid image.base64Data: non-empty base64 string required',
    };
  }

  const trimmedBase64 = base64Data.trim();
  if (trimmedBase64.length > MAX_IMAGE_BASE64_CHARS) {
    return {
      ok: false,
      status: 413,
      error: 'image.base64Data exceeds size limit',
    };
  }

  if (
    trimmedBase64.startsWith('data:') ||
    trimmedBase64.length % 4 !== 0 ||
    !BASE64_PATTERN.test(trimmedBase64)
  ) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid image.base64Data: must be pure base64 without data URL prefix',
    };
  }

  return {
    ok: true,
    value: {
      task,
      contents,
      image: {
        mimeType: 'image/jpeg',
        base64Data: trimmedBase64,
      },
    },
  };
}

function buildUpstreamGeminiBody(payload: ParsedRequestPayload): Record<string, unknown> {
  if (payload.task === 'single_registration' && payload.image) {
    return {
      contents: [
        {
          role: 'user',
          parts: [
            { text: payload.contents[0].text },
            {
              inlineData: {
                mimeType: payload.image.mimeType,
                data: payload.image.base64Data,
              },
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: MAX_OUTPUT_TOKENS_SINGLE_REGISTRATION,
      },
    };
  }

  // shopping_consultation: テキストのみ、検索グラウンディング tools は一切設定しない
  return {
    contents: payload.contents.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    generationConfig: {
      maxOutputTokens: MAX_OUTPUT_TOKENS_CONSULTATION,
    },
  };
}

function extractGeminiCandidateText(
  upstreamJson: unknown
): { ok: true; text: string; finishReason?: string } | { ok: false; error: string } {
  if (upstreamJson === null || typeof upstreamJson !== 'object' || Array.isArray(upstreamJson)) {
    return { ok: false, error: 'Upstream response is not a valid JSON object' };
  }

  const body = upstreamJson as {
    promptFeedback?: { blockReason?: unknown };
    candidates?: unknown;
  };

  if (typeof body.promptFeedback?.blockReason === 'string' && body.promptFeedback.blockReason) {
    return { ok: false, error: 'Upstream prompt was blocked by safety filters' };
  }

  if (!Array.isArray(body.candidates) || body.candidates.length === 0) {
    return { ok: false, error: 'Upstream response contains no candidates' };
  }

  const first = body.candidates[0] as {
    finishReason?: unknown;
    content?: { parts?: unknown };
  };

  const finishReason =
    typeof first?.finishReason === 'string' ? first.finishReason : undefined;

  if (finishReason && ABNORMAL_FINISH_REASONS.has(finishReason)) {
    return {
      ok: false,
      error: `Upstream generation ended abnormally (${finishReason})`,
    };
  }

  const parts = first?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) {
    return { ok: false, error: 'Upstream response contains no content parts' };
  }

  const textSegments: string[] = [];
  for (const part of parts) {
    if (part !== null && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
      textSegments.push((part as { text: string }).text);
    }
  }

  const combinedText = textSegments.join('').trim();
  if (!combinedText) {
    return { ok: false, error: 'Upstream response contains empty text' };
  }

  return { ok: true, text: combinedText, finishReason };
}

/**
 * GET /api/gemini — 利用可否・モデル設定の軽量ヘルスチェック（API キーは返さない）。
 */
export const onRequestGet = async (context: GeminiPagesContext): Promise<Response> => {
  const { request, env } = context;
  const fetchImpl = context.fetchFn ?? globalThis.fetch;
  const nowMs = context.nowMs ?? Date.now();

  const configured = resolveConfiguredGeminiEnv(env);
  if (!configured.ok) {
    return geminiError(configured.status, 'unconfigured', configured.error);
  }

  const authResult = await authenticateAccessRequest({
    request,
    env,
    fetchImpl,
    nowMs,
  });
  if (!authResult.ok) {
    return geminiError(authResult.status, mapAuthErrorCode(authResult.status), authResult.error);
  }

  return jsonResponse(
    {
      ok: true,
      enabled: true,
      model: configured.model,
    },
    200
  );
};

/**
 * POST /api/gemini — Cloudflare Access 保護下の無料枠 Gemini API プロキシ。
 */
export const onRequestPost = async (context: GeminiPagesContext): Promise<Response> => {
  const { request, env } = context;
  const fetchImpl = context.fetchFn ?? globalThis.fetch;
  const nowMs = context.nowMs ?? Date.now();
  const timeoutMs = context.timeoutMs ?? DEFAULT_UPSTREAM_TIMEOUT_MS;

  // 1. Fail-Closed 環境変数・許可モデル確認（Access env / モデル未設定・未許可時は 404、GEMINI_API_KEY 未設定時は 503）
  const configured = resolveConfiguredGeminiEnv(env);
  if (!configured.ok) {
    return geminiError(configured.status, 'unconfigured', configured.error);
  }

  // 2. Cloudflare Access JWT 検証 + ALLOWED_EMAILS 照合
  const authResult = await authenticateAccessRequest({
    request,
    env,
    fetchImpl,
    nowMs,
  });
  if (!authResult.ok) {
    return geminiError(authResult.status, mapAuthErrorCode(authResult.status), authResult.error);
  }

  // 3. Content-Type / Content-Length チェック
  if (!isJsonContentType(request)) {
    return geminiError(400, 'invalid_request', 'Content-Type must be application/json');
  }

  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BYTES) {
      return geminiError(413, 'invalid_request', 'Request payload exceeds size limit');
    }
  }

  const bodyResult = await readRequestBodyWithLimit(request, MAX_REQUEST_BYTES);
  if (!bodyResult.ok) {
    return geminiError(bodyResult.status, 'invalid_request', bodyResult.error);
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(bodyResult.text);
  } catch {
    return geminiError(400, 'invalid_request', 'Request body must be valid JSON');
  }

  const validation = validateAndParseRequestBody(parsedBody);
  if (!validation.ok) {
    return geminiError(validation.status, 'invalid_request', validation.error);
  }

  // 4. 上流 Gemini API 呼び出し（x-goog-api-key ヘッダーのみ・URL クエリ禁止・グラウンディング無効固定）
  const endpointUrl = `${GEMINI_API_BASE_URL}/${encodeURIComponent(configured.model)}:generateContent`;
  const upstreamBody = buildUpstreamGeminiBody(validation.value);

  const abortController = new AbortController();
  const timerId = setTimeout(() => {
    abortController.abort();
  }, timeoutMs);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetchImpl(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': configured.apiKey,
      },
      body: JSON.stringify(upstreamBody),
      signal: abortController.signal,
    });
  } catch (err: unknown) {
    const isAbort =
      (err instanceof Error && err.name === 'AbortError') || abortController.signal.aborted;
    if (isAbort) {
      return geminiError(504, 'upstream_unavailable', 'Upstream Gemini API timed out');
    }
    return geminiError(502, 'upstream_unavailable', 'Failed to reach upstream Gemini API');
  } finally {
    clearTimeout(timerId);
  }

  // 5. 上流ステータス分類（API キーや生の応答本文をクライアントへ露出しない）
  if (!upstreamRes.ok) {
    if (upstreamRes.status === 429) {
      return geminiError(
        429,
        'quota_exceeded',
        'Gemini API free-tier quota limit reached'
      );
    }
    if (upstreamRes.status === 400 || upstreamRes.status === 413) {
      return geminiError(
        upstreamRes.status,
        'invalid_request',
        'Gemini API rejected the request'
      );
    }
    if (upstreamRes.status === 503 || upstreamRes.status === 504) {
      return geminiError(
        upstreamRes.status,
        'upstream_unavailable',
        'Gemini API is temporarily unavailable'
      );
    }
    return geminiError(
      502,
      'upstream_unavailable',
      'Upstream Gemini API returned an unexpected error'
    );
  }

  // 6. 上流応答 JSON 検証とテキスト抽出
  let upstreamJson: unknown;
  try {
    upstreamJson = await upstreamRes.json();
  } catch {
    return geminiError(502, 'invalid_response', 'Upstream Gemini API returned invalid JSON');
  }

  const extracted = extractGeminiCandidateText(upstreamJson);
  if (!extracted.ok) {
    return geminiError(502, 'invalid_response', extracted.error);
  }

  return jsonResponse(
    {
      ok: true,
      task: validation.value.task,
      text: extracted.text,
      model: configured.model,
      finishReason: extracted.finishReason,
    },
    200
  );
};
