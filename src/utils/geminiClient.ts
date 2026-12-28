export type GeminiTask = 'shopping_consultation' | 'single_registration';

export type GeminiErrorCode =
  | 'unconfigured'
  | 'unauthorized'
  | 'quota_exceeded'
  | 'upstream_unavailable'
  | 'invalid_request'
  | 'invalid_response'
  | 'offline'
  | 'aborted';

export interface GeminiContentTurn {
  role: 'user' | 'model';
  text: string;
}

export interface GeminiImagePayload {
  mimeType: 'image/jpeg';
  base64Data: string;
}

export interface GeminiClientRequest {
  task: GeminiTask;
  contents: GeminiContentTurn[];
  image?: GeminiImagePayload;
}

export interface GeminiClientSuccess {
  ok: true;
  task: GeminiTask;
  text: string;
  model: string;
  finishReason?: string;
}

export interface GeminiClientFailure {
  ok: false;
  code: GeminiErrorCode;
  status?: number;
  message: string;
}

export type GeminiClientResult = GeminiClientSuccess | GeminiClientFailure;

export interface GeminiAvailabilityResult {
  enabled: boolean;
  model?: string;
  code?: GeminiErrorCode;
}

export interface GeminiClientOptions {
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  isOnline?: boolean;
}

const DEFAULT_CLIENT_TIMEOUT_MS = 55_000;
const GEMINI_ENDPOINT = '/api/gemini';
const VALID_ERROR_CODES = new Set<GeminiErrorCode>([
  'unconfigured',
  'unauthorized',
  'quota_exceeded',
  'upstream_unavailable',
  'invalid_request',
  'invalid_response',
  'offline',
  'aborted',
]);

/**
 * エラー分類コードをユーザー向けの日常語メッセージへ変換する純粋関数。
 */
export function getGeminiErrorMessage(code: GeminiErrorCode): string {
  switch (code) {
    case 'unconfigured':
      return 'この環境では Gemini API 連携は設定されていません。コピー方式をご利用ください。';
    case 'offline':
      return 'オフラインのため自動解析は利用できません。コピー方式をご利用ください。';
    case 'quota_exceeded':
      return 'Gemini API の無料枠上限に達しました。しばらく待つか、プロンプトをコピーして Gemini アプリで続行してください。';
    case 'unauthorized':
      return 'ログインセッションの期限が切れています。ページを再読み込みして再ログインしてください。';
    case 'upstream_unavailable':
      return 'Gemini との通信がタイムアウトまたは混雑しています。再試行するかコピー方式をご利用ください。';
    case 'invalid_request':
      return '送信データ（写真または入力内容）を確認し、再試行するかコピー方式をご利用ください。';
    case 'invalid_response':
      return 'Gemini から有効な回答を取得できませんでした。再試行するか、プロンプトをコピーして Gemini アプリで続行してください。';
    case 'aborted':
      return 'Gemini への通信をキャンセルしました。';
  }
}

/**
 * data URL（data:image/jpeg;base64,...）から /api/gemini 送信用の純粋 JPEG Base64 を抽出する。
 * JPEG 以外や空データの場合は null を返す。
 */
export function extractJpegBase64(dataUrl: string): GeminiImagePayload | null {
  if (typeof dataUrl !== 'string') return null;
  const trimmed = dataUrl.trim();
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(trimmed);
  if (!match || !match[1]) {
    return null;
  }
  const base64Data = match[1];
  if (base64Data.length % 4 !== 0) {
    return null;
  }
  return {
    mimeType: 'image/jpeg',
    base64Data,
  };
}

function resolveOnlineState(isOnline?: boolean): boolean {
  if (typeof isOnline === 'boolean') return isOnline;
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine;
  }
  return true;
}

function mapStatusToErrorCode(status: number, bodyCode?: unknown): GeminiErrorCode {
  if (typeof bodyCode === 'string' && VALID_ERROR_CODES.has(bodyCode as GeminiErrorCode)) {
    return bodyCode as GeminiErrorCode;
  }
  if (status === 404) return 'unconfigured';
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 429) return 'quota_exceeded';
  if (status === 400 || status === 413) return 'invalid_request';
  return 'upstream_unavailable';
}

function createLinkedAbortController(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number
): {
  controller: AbortController;
  didTimeout: () => boolean;
  cleanup: () => void;
} {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort();
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  return {
    controller,
    didTimeout: () => timedOut,
    cleanup: () => {
      clearTimeout(timerId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

/**
 * GET /api/gemini でプロキシの有効化状態を軽量確認する純粋クライアント関数。
 */
export async function checkGeminiAvailability(
  options: GeminiClientOptions = {}
): Promise<GeminiAvailabilityResult> {
  if (!resolveOnlineState(options.isOnline)) {
    return { enabled: false, code: 'offline' };
  }

  const fetchImpl = options.fetchFn ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const linked = createLinkedAbortController(options.signal, timeoutMs);

  try {
    const res = await fetchImpl(GEMINI_ENDPOINT, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      signal: linked.controller.signal,
    });

    let body: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await res.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = null;
    }

    if (!res.ok) {
      return {
        enabled: false,
        code: mapStatusToErrorCode(res.status, body?.code),
      };
    }

    if (body?.ok === true && body.enabled === true) {
      return {
        enabled: true,
        model: typeof body.model === 'string' ? body.model : undefined,
      };
    }

    return { enabled: false, code: 'unconfigured' };
  } catch {
    if (options.signal?.aborted) {
      return { enabled: false, code: 'aborted' };
    }
    return { enabled: false, code: 'upstream_unavailable' };
  } finally {
    linked.cleanup();
  }
}

/**
 * POST /api/gemini を呼び出す純粋クライアント関数。
 * API キー・localStorage・React 状態に一切依存しない。
 */
export async function callGeminiProxy(
  request: GeminiClientRequest,
  options: GeminiClientOptions = {}
): Promise<GeminiClientResult> {
  if (!resolveOnlineState(options.isOnline)) {
    return {
      ok: false,
      code: 'offline',
      message: getGeminiErrorMessage('offline'),
    };
  }

  if (request.task === 'single_registration') {
    if (!request.image || request.image.mimeType !== 'image/jpeg' || !request.image.base64Data.trim()) {
      return {
        ok: false,
        code: 'invalid_request',
        message: '写真を選択してから自動解析を実行してください。',
      };
    }
  } else if (request.task === 'shopping_consultation') {
    if (request.image !== undefined) {
      return {
        ok: false,
        code: 'invalid_request',
        message: '買い足し相談では写真を送信できません。',
      };
    }
  }

  const fetchImpl = options.fetchFn ?? globalThis.fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_CLIENT_TIMEOUT_MS;
  const linked = createLinkedAbortController(options.signal, timeoutMs);

  try {
    const res = await fetchImpl(GEMINI_ENDPOINT, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal: linked.controller.signal,
    });

    let body: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await res.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = null;
    }

    if (!res.ok) {
      const code = mapStatusToErrorCode(res.status, body?.code);
      return {
        ok: false,
        code,
        status: res.status,
        message: getGeminiErrorMessage(code),
      };
    }

    if (
      body?.ok === true &&
      typeof body.text === 'string' &&
      body.text.trim().length > 0 &&
      (body.task === 'shopping_consultation' || body.task === 'single_registration')
    ) {
      return {
        ok: true,
        task: body.task,
        text: body.text,
        model: typeof body.model === 'string' ? body.model : '',
        finishReason: typeof body.finishReason === 'string' ? body.finishReason : undefined,
      };
    }

    return {
      ok: false,
      code: 'invalid_response',
      status: res.status,
      message: getGeminiErrorMessage('invalid_response'),
    };
  } catch {
    if (options.signal?.aborted && !linked.didTimeout()) {
      return {
        ok: false,
        code: 'aborted',
        message: getGeminiErrorMessage('aborted'),
      };
    }
    return {
      ok: false,
      code: 'upstream_unavailable',
      message: getGeminiErrorMessage('upstream_unavailable'),
    };
  } finally {
    linked.cleanup();
  }
}
