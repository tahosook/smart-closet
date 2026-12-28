import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearJwksCache } from '../../functions/_lib/accessAuth.ts';
import {
  onRequestGet as geminiOnRequestGet,
  onRequestPost as geminiOnRequestPost,
  MAX_REQUEST_BYTES,
  MAX_CONSULTATION_TURNS,
} from '../../functions/api/gemini.ts';
import {
  extractJpegBase64,
  checkGeminiAvailability,
  callGeminiProxy,
  getGeminiErrorMessage,
} from '../../src/utils/geminiClient.ts';

const toBase64Url = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

async function createAuthFixture() {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const kid = 'gemini-test-kid-1';
  const teamDomain = 'https://smart-closet-djw-pages.cloudflareaccess.com';
  const aud = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const fixedNowMs = 1_800_000_000_000;
  const fixedNowSec = Math.floor(fixedNowMs / 1000);

  const signJwt = async (email = 'tahosook@gmail.com') => {
    const header = { alg: 'RS256', kid, typ: 'JWT' };
    const payload = {
      iss: teamDomain,
      aud: [aud],
      exp: fixedNowSec + 3600,
      nbf: fixedNowSec - 60,
      iat: fixedNowSec - 60,
      email,
    };
    const headerB64 = toBase64Url(JSON.stringify(header));
    const payloadB64 = toBase64Url(JSON.stringify(payload));
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', keyPair.privateKey, signingInput);
    return `${headerB64}.${payloadB64}.${toBase64Url(new Uint8Array(signature))}`;
  };

  const jwksResponse = () =>
    new Response(
      JSON.stringify({
        keys: [{ ...publicJwk, kid, alg: 'RS256', use: 'sig' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  const fakeApiKey = 'fake-gemini-key-for-unit-test';
  const baseEnv = {
    GEMINI_API_KEY: fakeApiKey,
    GEMINI_MODEL: 'gemini-helium',
    ALLOWED_EMAILS: 'tahosook@gmail.com',
    CF_ACCESS_TEAM_DOMAIN: teamDomain,
    CF_ACCESS_AUD: aud,
  };

  return { teamDomain, fixedNowMs, fakeApiKey, baseEnv, signJwt, jwksResponse };
}

function makePostRequest(body, jwt, extraHeaders = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (jwt) {
    headers['Cf-Access-Jwt-Assertion'] = jwt;
  }
  return new Request('https://smart-closet-djw.pages.dev/api/gemini', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('Cloudflare Pages Function /api/gemini & geminiClient.ts', () => {
  test('GET /api/gemini: fail-closed env check, auth, and safe status response', async () => {
    clearJwksCache();
    const { teamDomain, fixedNowMs, fakeApiKey, baseEnv, signJwt, jwksResponse } =
      await createAuthFixture();
    const validJwt = await signJwt();

    const mockFetch = async (url) => {
      assert.equal(url, `${teamDomain}/cdn-cgi/access/certs`);
      return jwksResponse();
    };

    // Missing GEMINI_API_KEY -> 503 unconfigured
    const resMissingKey = await geminiOnRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/gemini', {
        headers: { 'Cf-Access-Jwt-Assertion': validJwt },
      }),
      env: { ...baseEnv, GEMINI_API_KEY: undefined },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resMissingKey.status, 503);
    assert.equal((await resMissingKey.json()).code, 'unconfigured');
    assert.ok(resMissingKey.headers.get('Cache-Control')?.includes('no-store'));

    // Missing GEMINI_MODEL -> 404 unconfigured
    const resMissingModel = await geminiOnRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/gemini', {
        headers: { 'Cf-Access-Jwt-Assertion': validJwt },
      }),
      env: { ...baseEnv, GEMINI_MODEL: undefined },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resMissingModel.status, 404);
    assert.equal((await resMissingModel.json()).code, 'unconfigured');

    // Unlisted model -> 404 unconfigured
    const resBadModel = await geminiOnRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/gemini', {
        headers: { 'Cf-Access-Jwt-Assertion': validJwt },
      }),
      env: { ...baseEnv, GEMINI_MODEL: 'gemini-ultra-paid-unknown' },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resBadModel.status, 404);
    assert.equal((await resBadModel.json()).code, 'unconfigured');

    // No JWT -> 401 unauthorized
    const resNoJwt = await geminiOnRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/gemini'),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resNoJwt.status, 401);
    assert.equal((await resNoJwt.json()).code, 'unauthorized');

    // Success -> 200 without leaking API key
    const resOk = await geminiOnRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/gemini', {
        headers: { 'Cf-Access-Jwt-Assertion': validJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resOk.status, 200);
    const okBodyText = await resOk.text();
    assert.equal(okBodyText.includes(fakeApiKey), false);
    const okBody = JSON.parse(okBodyText);
    assert.equal(okBody.ok, true);
    assert.equal(okBody.enabled, true);
    assert.equal(okBody.model, 'gemini-helium');
  });

  test('POST /api/gemini: strict request validation (image required/forbidden, forbidden fields, size)', async () => {
    clearJwksCache();
    const { teamDomain, fixedNowMs, baseEnv, signJwt, jwksResponse } = await createAuthFixture();
    const validJwt = await signJwt();
    const unallowedJwt = await signJwt('stranger@example.com');

    let upstreamCalled = false;
    const mockFetch = async (url) => {
      if (url === `${teamDomain}/cdn-cgi/access/certs`) return jwksResponse();
      upstreamCalled = true;
      throw new Error(`Unexpected upstream call: ${url}`);
    };

    const callPost = (req, env = baseEnv) =>
      geminiOnRequestPost({ request: req, env, fetchFn: mockFetch, nowMs: fixedNowMs });

    // Unauthorized email -> 403
    const resForbidden = await callPost(
      makePostRequest({ task: 'shopping_consultation', contents: [{ role: 'user', text: '相談' }] }, unallowedJwt)
    );
    assert.equal(resForbidden.status, 403);
    assert.equal((await resForbidden.json()).code, 'unauthorized');

    // Non-JSON Content-Type -> 400
    const resBadType = await callPost(
      makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: '相談' }] },
        validJwt,
        { 'Content-Type': 'text/plain' }
      )
    );
    assert.equal(resBadType.status, 400);
    assert.equal((await resBadType.json()).code, 'invalid_request');

    // Forbidden fields (tools / model / apiKey) -> 400
    for (const badBody of [
      { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }], tools: [{ google_search: {} }] },
      { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }], model: 'gemini-2.5-pro' },
      { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }], generationConfig: { maxOutputTokens: 99999 } },
      { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }], apiKey: 'override' },
    ]) {
      const res = await callPost(makePostRequest(badBody, validJwt));
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, 'invalid_request');
    }

    // Declared Content-Length over limit -> 413
    const resTooLargeHeader = await callPost(
      makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
        validJwt,
        { 'Content-Length': String(MAX_REQUEST_BYTES + 1) }
      )
    );
    assert.equal(resTooLargeHeader.status, 413);

    // Missing GEMINI_API_KEY on POST -> 503 unconfigured
    const resPostMissingKey = await callPost(
      makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
        validJwt
      ),
      { ...baseEnv, GEMINI_API_KEY: undefined }
    );
    assert.equal(resPostMissingKey.status, 503);
    assert.equal((await resPostMissingKey.json()).code, 'unconfigured');

    // Actual byte size over limit without Content-Length -> 413 (streaming abort)
    let chunksPulled = 0;
    let streamCancelled = false;
    const chunkBytes = 1024 * 1024; // 1 MB
    const oversizedStream = new ReadableStream({
      pull(controller) {
        chunksPulled++;
        if (chunksPulled <= 10) {
          controller.enqueue(new Uint8Array(chunkBytes).fill(97));
        } else {
          controller.close();
        }
      },
      cancel() {
        streamCancelled = true;
      },
    });
    const streamReq = new Request('https://smart-closet-djw.pages.dev/api/gemini', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Cf-Access-Jwt-Assertion': validJwt,
      },
      body: oversizedStream,
      duplex: 'half',
    });
    const resTooLargeActual = await callPost(streamReq);
    assert.equal(resTooLargeActual.status, 413);
    assert.equal((await resTooLargeActual.json()).code, 'invalid_request');
    assert.equal(streamCancelled, true, 'Oversized request stream must be cancelled immediately');
    assert.ok(chunksPulled <= 4, `Stream must stop reading shortly after exceeding 2MB (pulled ${chunksPulled} chunks)`);

    // shopping_consultation with image -> 400
    const resConsultWithImage = await callPost(
      makePostRequest(
        {
          task: 'shopping_consultation',
          contents: [{ role: 'user', text: '買い足し相談' }],
          image: { mimeType: 'image/jpeg', base64Data: '/9j/4AAQ' },
        },
        validJwt
      )
    );
    assert.equal(resConsultWithImage.status, 400);
    assert.equal((await resConsultWithImage.json()).code, 'invalid_request');

    // shopping_consultation exceeding max turns -> 400
    const tooManyTurns = Array.from({ length: MAX_CONSULTATION_TURNS + 1 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'model',
      text: `turn-${i}`,
    }));
    const resTooManyTurns = await callPost(
      makePostRequest({ task: 'shopping_consultation', contents: tooManyTurns }, validJwt)
    );
    assert.equal(resTooManyTurns.status, 400);

    // single_registration missing image -> 400
    const resSingleNoImage = await callPost(
      makePostRequest(
        { task: 'single_registration', contents: [{ role: 'user', text: '解析して' }] },
        validJwt
      )
    );
    assert.equal(resSingleNoImage.status, 400);
    assert.equal((await resSingleNoImage.json()).code, 'invalid_request');

    // single_registration with empty / png / data URL prefix image -> 400
    for (const badImage of [
      { mimeType: 'image/jpeg', base64Data: '' },
      { mimeType: 'image/png', base64Data: '/9j/4AAQ' },
      { mimeType: 'image/jpeg', base64Data: 'data:image/jpeg;base64,/9j/4AAQ' },
      { mimeType: 'image/jpeg', base64Data: 'not!base64!' },
    ]) {
      const res = await callPost(
        makePostRequest(
          {
            task: 'single_registration',
            contents: [{ role: 'user', text: '解析して' }],
            image: badImage,
          },
          validJwt
        )
      );
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, 'invalid_request');
    }

    // single_registration with multiple turns -> 400
    const resSingleMultiTurn = await callPost(
      makePostRequest(
        {
          task: 'single_registration',
          contents: [
            { role: 'user', text: '1' },
            { role: 'model', text: '2' },
            { role: 'user', text: '3' },
          ],
          image: { mimeType: 'image/jpeg', base64Data: '/9j/4AAQ' },
        },
        validJwt
      )
    );
    assert.equal(resSingleMultiTurn.status, 400);

    assert.equal(upstreamCalled, false, 'Validation failures must never call upstream Gemini API');
  });

  test('POST /api/gemini: upstream calls, header-only key, grounding disabled, and error mapping', async () => {
    clearJwksCache();
    const { teamDomain, fixedNowMs, fakeApiKey, baseEnv, signJwt, jwksResponse } =
      await createAuthFixture();
    const validJwt = await signJwt();

    const capturedCalls = [];
    let upstreamResponder = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: { parts: [{ text: 'ネイビーのスラックスがおすすめです。' }] },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );

    const mockFetch = async (url, init) => {
      if (url === `${teamDomain}/cdn-cgi/access/certs`) return jwksResponse();
      capturedCalls.push({ url, init });
      return upstreamResponder(url, init);
    };

    // 1. Shopping consultation success (with GEMINI_ALLOWED_MODELS override)
    const customModelEnv = {
      ...baseEnv,
      GEMINI_MODEL: 'gemini-3.5-helium-preview',
      GEMINI_ALLOWED_MODELS: 'gemini-3.5-helium-preview',
    };
    const resConsult = await geminiOnRequestPost({
      request: makePostRequest(
        {
          task: 'shopping_consultation',
          contents: [
            { role: 'user', text: '初回相談' },
            { role: 'model', text: '提案します' },
            { role: 'user', text: '出社向けで絞り込んで' },
          ],
        },
        validJwt
      ),
      env: customModelEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resConsult.status, 200);
    assert.ok(resConsult.headers.get('Cache-Control')?.includes('no-store'));
    const consultData = await resConsult.json();
    assert.equal(consultData.ok, true);
    assert.equal(consultData.text, 'ネイビーのスラックスがおすすめです。');
    assert.equal(consultData.model, 'gemini-3.5-helium-preview');

    assert.equal(capturedCalls.length, 1);
    const call1 = capturedCalls[0];
    assert.equal(
      call1.url,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-helium-preview:generateContent'
    );
    assert.equal(call1.url.includes('key='), false, 'API key must never be placed in URL query');
    assert.equal(call1.init.headers['x-goog-api-key'], fakeApiKey);
    const body1 = JSON.parse(call1.init.body);
    assert.equal(body1.tools, undefined, 'Search grounding tools must remain disabled');
    assert.equal(body1.contents.length, 3);
    assert.equal(body1.generationConfig.responseMimeType, undefined);

    // 2. Single registration success with inlineData + JSON mimeType
    upstreamResponder = () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: { parts: [{ text: '{"id":"S10","category":"shirt"}' }] },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    const resSingle = await geminiOnRequestPost({
      request: makePostRequest(
        {
          task: 'single_registration',
          contents: [{ role: 'user', text: '1着解析プロンプト' }],
          image: { mimeType: 'image/jpeg', base64Data: '/9j/4AAQ' },
        },
        validJwt
      ),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resSingle.status, 200);
    const singleData = await resSingle.json();
    assert.equal(singleData.text, '{"id":"S10","category":"shirt"}');

    const body2 = JSON.parse(capturedCalls[1].init.body);
    assert.equal(body2.tools, undefined);
    assert.equal(body2.generationConfig.responseMimeType, 'application/json');
    assert.deepEqual(body2.contents[0].parts[1], {
      inlineData: { mimeType: 'image/jpeg', data: '/9j/4AAQ' },
    });

    // 3. Upstream 429 -> quota_exceeded
    upstreamResponder = () => new Response('Quota exceeded', { status: 429 });
    const res429 = await geminiOnRequestPost({
      request: makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
        validJwt
      ),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(res429.status, 429);
    assert.equal((await res429.json()).code, 'quota_exceeded');

    // 4. Upstream 401 -> 502 upstream_unavailable (never leaks key)
    upstreamResponder = () => new Response(`bad key ${fakeApiKey}`, { status: 401 });
    const resUpAuth = await geminiOnRequestPost({
      request: makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
        validJwt
      ),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resUpAuth.status, 502);
    const upAuthText = await resUpAuth.text();
    assert.equal(upAuthText.includes(fakeApiKey), false);
    assert.equal(JSON.parse(upAuthText).code, 'upstream_unavailable');

    // 5. Upstream timeout (AbortError) -> 504 upstream_unavailable
    upstreamResponder = (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    const resTimeout = await geminiOnRequestPost({
      request: makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
        validJwt
      ),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
      timeoutMs: 20,
    });
    assert.equal(resTimeout.status, 504);
    assert.equal((await resTimeout.json()).code, 'upstream_unavailable');

    // 6. Upstream abnormal / empty responses -> 502 invalid_response
    for (const badPayload of [
      { candidates: [] },
      { promptFeedback: { blockReason: 'SAFETY' } },
      { candidates: [{ finishReason: 'SAFETY', content: { parts: [{ text: 'blocked' }] } }] },
      { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'truncated' }] } }] },
      { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '   ' }] } }] },
    ]) {
      upstreamResponder = () =>
        new Response(JSON.stringify(badPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      const resBad = await geminiOnRequestPost({
        request: makePostRequest(
          { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
          validJwt
        ),
        env: baseEnv,
        fetchFn: mockFetch,
        nowMs: fixedNowMs,
      });
      assert.equal(resBad.status, 502);
      assert.equal((await resBad.json()).code, 'invalid_response');
    }

    // Non-JSON 200 response -> 502 invalid_response
    upstreamResponder = () => new Response('<html>oops</html>', { status: 200 });
    const resNonJson = await geminiOnRequestPost({
      request: makePostRequest(
        { task: 'shopping_consultation', contents: [{ role: 'user', text: 'hi' }] },
        validJwt
      ),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resNonJson.status, 502);
    assert.equal((await resNonJson.json()).code, 'invalid_response');
  });

  test('geminiClient.ts: base64 extraction, offline guard, validation, availability & error mapping', async () => {
    // 1. extractJpegBase64
    assert.deepEqual(extractJpegBase64('data:image/jpeg;base64,/9j/4AAQ'), {
      mimeType: 'image/jpeg',
      base64Data: '/9j/4AAQ',
    });
    assert.equal(extractJpegBase64('data:image/png;base64,iVBORw0K'), null);
    assert.equal(extractJpegBase64('data:image/jpeg;base64,'), null);
    assert.equal(extractJpegBase64('not-a-data-url'), null);

    let fetchCalls = 0;
    const neverFetch = async () => {
      fetchCalls++;
      throw new Error('Should not be called');
    };

    // 2. Offline guard skips network
    const offlineAvail = await checkGeminiAvailability({ fetchFn: neverFetch, isOnline: false });
    assert.deepEqual(offlineAvail, { enabled: false, code: 'offline' });
    const offlineRes = await callGeminiProxy(
      { task: 'shopping_consultation', contents: [{ role: 'user', text: '相談' }] },
      { fetchFn: neverFetch, isOnline: false }
    );
    assert.equal(offlineRes.ok, false);
    assert.equal(offlineRes.code, 'offline');
    assert.equal(offlineRes.message, getGeminiErrorMessage('offline'));

    // 3. Client-side image requirement / prohibition checks
    const missingImg = await callGeminiProxy(
      { task: 'single_registration', contents: [{ role: 'user', text: '解析' }] },
      { fetchFn: neverFetch, isOnline: true }
    );
    assert.equal(missingImg.ok, false);
    assert.equal(missingImg.code, 'invalid_request');

    const extraImg = await callGeminiProxy(
      {
        task: 'shopping_consultation',
        contents: [{ role: 'user', text: '相談' }],
        image: { mimeType: 'image/jpeg', base64Data: '/9j/4AAQ' },
      },
      { fetchFn: neverFetch, isOnline: true }
    );
    assert.equal(extraImg.ok, false);
    assert.equal(extraImg.code, 'invalid_request');
    assert.equal(fetchCalls, 0);

    // 4. checkGeminiAvailability 404 & 200
    const avail404 = await checkGeminiAvailability({
      isOnline: true,
      fetchFn: async () => new Response(JSON.stringify({ ok: false, code: 'unconfigured' }), { status: 404 }),
    });
    assert.deepEqual(avail404, { enabled: false, code: 'unconfigured' });

    const avail200 = await checkGeminiAvailability({
      isOnline: true,
      fetchFn: async () =>
        new Response(JSON.stringify({ ok: true, enabled: true, model: 'gemini-helium' }), { status: 200 }),
    });
    assert.deepEqual(avail200, { enabled: true, model: 'gemini-helium' });

    // 5. callGeminiProxy success & error code preservation
    const okRes = await callGeminiProxy(
      {
        task: 'single_registration',
        contents: [{ role: 'user', text: '解析' }],
        image: { mimeType: 'image/jpeg', base64Data: '/9j/4AAQ' },
      },
      {
        isOnline: true,
        fetchFn: async (url, init) => {
          assert.equal(url, '/api/gemini');
          assert.equal(init.credentials, 'same-origin');
          assert.equal(init.cache, 'no-store');
          return new Response(
            JSON.stringify({
              ok: true,
              task: 'single_registration',
              text: '{"id":"S10"}',
              model: 'gemini-helium',
              finishReason: 'STOP',
            }),
            { status: 200 }
          );
        },
      }
    );
    assert.equal(okRes.ok, true);
    assert.equal(okRes.text, '{"id":"S10"}');

    const invalidRespRes = await callGeminiProxy(
      { task: 'shopping_consultation', contents: [{ role: 'user', text: '相談' }] },
      {
        isOnline: true,
        fetchFn: async () =>
          new Response(JSON.stringify({ ok: false, code: 'invalid_response', error: 'blocked' }), {
            status: 502,
          }),
      }
    );
    assert.equal(invalidRespRes.ok, false);
    assert.equal(invalidRespRes.code, 'invalid_response');
    assert.equal(invalidRespRes.message, getGeminiErrorMessage('invalid_response'));

    // 6. External abort vs timeout distinction
    const extController = new AbortController();
    extController.abort();
    const abortedRes = await callGeminiProxy(
      { task: 'shopping_consultation', contents: [{ role: 'user', text: '相談' }] },
      {
        isOnline: true,
        signal: extController.signal,
        fetchFn: async (_url, init) =>
          new Promise((_resolve, reject) => {
            if (init.signal.aborted) {
              const err = new Error('aborted');
              err.name = 'AbortError';
              reject(err);
            }
          }),
      }
    );
    assert.equal(abortedRes.ok, false);
    assert.equal(abortedRes.code, 'aborted');

    const timeoutRes = await callGeminiProxy(
      { task: 'shopping_consultation', contents: [{ role: 'user', text: '相談' }] },
      {
        isOnline: true,
        timeoutMs: 20,
        fetchFn: async (_url, init) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              const err = new Error('timeout');
              err.name = 'AbortError';
              reject(err);
            });
          }),
      }
    );
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.code, 'upstream_unavailable');
  });
});
