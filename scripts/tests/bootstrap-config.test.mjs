import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet, clearJwksCache } from '../../functions/api/bootstrap-config.ts';
import { projectRoot, createGasEnvironment } from './helpers/gas-test-helpers.mjs';

describe('Cloudflare Pages Function bootstrap-config.ts & Image Folder Sync', () => {
  test('TC 13: Access JWT RS256 verification, claims, key rotation & fail-closed behavior', async () => {
    const bootstrapTsPath = path.join(projectRoot, 'functions/api/bootstrap-config.ts');
    assert.ok(fs.existsSync(bootstrapTsPath), 'functions/api/bootstrap-config.ts must exist');

    const toBase64Url = (input) =>
      Buffer.from(input)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/g, '');

    const generateTestRsaKey = async (kid) => {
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
      return {
        kid,
        privateKey: keyPair.privateKey,
        publicJwk: {
          ...publicJwk,
          kid,
          alg: 'RS256',
          use: 'sig',
        },
      };
    };

    const signJwt = async (header, payload, privateKey) => {
      const headerB64 = toBase64Url(JSON.stringify(header));
      const payloadB64 = toBase64Url(JSON.stringify(payload));
      const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
      const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, signingInput);
      const sigB64 = toBase64Url(new Uint8Array(signature));
      return `${headerB64}.${payloadB64}.${sigB64}`;
    };

    const key1 = await generateTestRsaKey('kid-primary-1');
    const key2 = await generateTestRsaKey('kid-rotated-2');
    const rogueKey = await generateTestRsaKey('kid-primary-1');

    const validUrl = 'https://script.google.com/macros/s/AKfycb_sample/exec';
    const validToken = 'sc_testtoken12345';
    const allowedEmails = 'tahosook@gmail.com,family@example.com';
    const teamDomain = 'https://smart-closet-djw-pages.cloudflareaccess.com';
    const validAud = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const fixedNowMs = 1_800_000_000_000;
    const fixedNowSec = Math.floor(fixedNowMs / 1000);

    const baseEnv = {
      GAS_WEB_APP_URL: validUrl,
      GAS_SECRET_TOKEN: validToken,
      ALLOWED_EMAILS: allowedEmails,
      CF_ACCESS_TEAM_DOMAIN: `${teamDomain}/`,
      CF_ACCESS_AUD: validAud,
    };

    let currentJwksKeys = [key1.publicJwk];
    let certsFetchCount = 0;
    let certsShouldFail = false;

    const mockFetch = async (url) => {
      assert.equal(
        url,
        `${teamDomain}/cdn-cgi/access/certs`,
        'JWKS fetch URL must match normalized team domain certs endpoint'
      );
      certsFetchCount++;
      if (certsShouldFail) {
        return new Response('Upstream error', { status: 500 });
      }
      return new Response(JSON.stringify({ keys: currentJwksKeys }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const makeValidClaims = (overrides = {}) => ({
      iss: teamDomain,
      aud: [validAud],
      exp: fixedNowSec + 3600,
      nbf: fixedNowSec - 60,
      iat: fixedNowSec - 60,
      email: 'tahosook@gmail.com',
      ...overrides,
    });

    clearJwksCache();

    // 1. Missing env -> 404
    const resMissingEnv = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Authenticated-User-Email': 'tahosook@gmail.com' },
      }),
      env: { GAS_WEB_APP_URL: validUrl },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resMissingEnv.status, 404);
    const dataMissingEnv = await resMissingEnv.json();
    assert.equal(dataMissingEnv.ok, false);
    assert.ok(resMissingEnv.headers.get('Cache-Control')?.includes('no-store'));

    const resMissingAccessEnv = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config'),
      env: {
        GAS_WEB_APP_URL: validUrl,
        GAS_SECRET_TOKEN: validToken,
        ALLOWED_EMAILS: allowedEmails,
      },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resMissingAccessEnv.status, 404);

    // 1b. Invalid URL / team domain -> 404
    const resBadUrl = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config'),
      env: {
        ...baseEnv,
        GAS_WEB_APP_URL: 'https://evil.example.com/exec',
      },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resBadUrl.status, 404);

    const resBadTeamDomain = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config'),
      env: {
        ...baseEnv,
        CF_ACCESS_TEAM_DOMAIN: 'https://evil.example.com',
      },
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resBadTeamDomain.status, 404);

    // 2. Missing JWT (spoofed email header only) -> 401
    const resNoJwt = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Authenticated-User-Email': 'tahosook@gmail.com' },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resNoJwt.status, 401);
    assert.equal((await resNoJwt.json()).ok, false);
    assert.equal(certsFetchCount, 0, 'Missing JWT must fail before fetching JWKS');

    // 3. Malformed / alg=none / wrong key / tampered payload -> 401
    const resMalformed = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': 'not-a-jwt' },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resMalformed.status, 401);

    const algNoneJwt = `${toBase64Url(JSON.stringify({ alg: 'none', kid: key1.kid }))}.${toBase64Url(
      JSON.stringify(makeValidClaims())
    )}.fakeSig`;
    const resAlgNone = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': algNoneJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resAlgNone.status, 401);

    const wrongKeyJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims(),
      rogueKey.privateKey
    );
    const resWrongSig = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': wrongKeyJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resWrongSig.status, 401);
    assert.equal(certsFetchCount, 1);

    const validJwtForTamper = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims(),
      key1.privateKey
    );
    const tamperParts = validJwtForTamper.split('.');
    const tamperedJwt = `${tamperParts[0]}.${toBase64Url(
      JSON.stringify(makeValidClaims({ email: 'attacker@example.com' }))
    )}.${tamperParts[2]}`;
    const resTampered = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': tamperedJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resTampered.status, 401);
    assert.equal(certsFetchCount, 1, 'Cached JWKS must be reused within TTL');

    // 4. Expired / future nbf / wrong iss / wrong aud / missing email -> 401 / 403
    const expiredJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ exp: fixedNowSec - 120 }),
      key1.privateKey
    );
    const resExpired = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': expiredJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resExpired.status, 401);

    const futureNbfJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ nbf: fixedNowSec + 120 }),
      key1.privateKey
    );
    const resFutureNbf = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': futureNbfJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resFutureNbf.status, 401);

    const wrongIssJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ iss: 'https://other-team.cloudflareaccess.com' }),
      key1.privateKey
    );
    const resWrongIss = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': wrongIssJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resWrongIss.status, 401);

    const wrongAudJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ aud: ['ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'] }),
      key1.privateKey
    );
    const resWrongAud = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': wrongAudJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resWrongAud.status, 403);

    const noEmailClaimJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ email: '' }),
      key1.privateKey
    );
    const resNoEmailClaim = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': noEmailClaimJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resNoEmailClaim.status, 401);

    // 5. Header mismatch / unallowed email -> 403
    const validUserJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ email: 'TAHOSOOK@GMAIL.COM' }),
      key1.privateKey
    );
    const resHeaderMismatch = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: {
          'Cf-Access-Jwt-Assertion': validUserJwt,
          'Cf-Access-Authenticated-User-Email': 'family@example.com',
        },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resHeaderMismatch.status, 403);

    const unallowedJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ email: 'unauthorized@example.com' }),
      key1.privateKey
    );
    const resForbidden = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: {
          'Cf-Access-Jwt-Assertion': unallowedJwt,
          'Cf-Access-Authenticated-User-Email': 'unauthorized@example.com',
        },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resForbidden.status, 403);
    assert.equal((await resForbidden.json()).ok, false);

    // 6. Valid JWT -> 200
    const resSuccess = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: {
          'Cf-Access-Jwt-Assertion': validUserJwt,
          'Cf-Access-Authenticated-User-Email': 'tahosook@gmail.com',
        },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resSuccess.status, 200);
    assert.ok(resSuccess.headers.get('Cache-Control')?.includes('no-store'));
    const dataSuccess = await resSuccess.json();
    assert.equal(dataSuccess.ok, true);
    assert.equal(dataSuccess.webAppUrl, validUrl);
    assert.equal(dataSuccess.secretToken, validToken);
    assert.equal(dataSuccess.userEmail, 'tahosook@gmail.com');

    // 7. Cookie fallback + string aud
    const familyJwt = await signJwt(
      { alg: 'RS256', kid: key1.kid, typ: 'JWT' },
      makeValidClaims({ email: 'family@example.com', aud: validAud }),
      key1.privateKey
    );
    const resFamilyCookie = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { Cookie: `other=1; CF_Authorization=${familyJwt}` },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resFamilyCookie.status, 200);
    const dataFamilyCookie = await resFamilyCookie.json();
    assert.equal(dataFamilyCookie.ok, true);
    assert.equal(dataFamilyCookie.userEmail, 'family@example.com');
    assert.equal(certsFetchCount, 1, 'Valid cookie flow should also reuse cached JWKS');

    // 8. Key rotation
    currentJwksKeys = [key1.publicJwk, key2.publicJwk];
    const rotatedJwt = await signJwt(
      { alg: 'RS256', kid: key2.kid, typ: 'JWT' },
      makeValidClaims({ email: 'tahosook@gmail.com' }),
      key2.privateKey
    );
    const resRotated = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': rotatedJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resRotated.status, 200);
    assert.equal(certsFetchCount, 2, 'Unknown kid must trigger fresh JWKS fetch for key rotation');

    // 8b. Unknown kid rate-limit within TTL
    clearJwksCache();
    certsFetchCount = 0;
    currentJwksKeys = [key1.publicJwk];

    const resWarmCache = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resWarmCache.status, 200);
    assert.equal(certsFetchCount, 1);

    const unknownKidJwt1 = await signJwt(
      { alg: 'RS256', kid: 'kid-unknown-1', typ: 'JWT' },
      makeValidClaims({ email: 'tahosook@gmail.com' }),
      key1.privateKey
    );
    const resUnknown1 = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': unknownKidJwt1 },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs + 1_000,
    });
    assert.equal(resUnknown1.status, 401);
    assert.equal(certsFetchCount, 2, 'First unknown kid within TTL triggers 1 forced JWKS refresh');

    for (const [idx, kidName] of ['kid-unknown-2', 'kid-unknown-3'].entries()) {
      const unknownJwt = await signJwt(
        { alg: 'RS256', kid: kidName, typ: 'JWT' },
        makeValidClaims({ email: 'tahosook@gmail.com' }),
        key1.privateKey
      );
      const resUnknownFollowup = await onRequestGet({
        request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
          headers: { 'Cf-Access-Jwt-Assertion': unknownJwt },
        }),
        env: baseEnv,
        fetchFn: mockFetch,
        nowMs: fixedNowMs + (idx + 2) * 10_000,
      });
      assert.equal(resUnknownFollowup.status, 401);
      assert.equal(
        certsFetchCount,
        2,
        `Subsequent unknown kid (${kidName}) within TTL must NOT trigger additional JWKS fetch`
      );
    }

    const resValidDuringCooldown = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs + 30_000,
    });
    assert.equal(resValidDuringCooldown.status, 200);
    assert.equal(certsFetchCount, 2);

    currentJwksKeys = [key1.publicJwk, key2.publicJwk];
    const afterTtlMs = fixedNowMs + 10 * 60 * 1000 + 2_000;
    const rotatedAfterTtlJwt = await signJwt(
      { alg: 'RS256', kid: key2.kid, typ: 'JWT' },
      makeValidClaims({
        email: 'tahosook@gmail.com',
        exp: Math.floor(afterTtlMs / 1000) + 3600,
      }),
      key2.privateKey
    );
    const resAfterTtl = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': rotatedAfterTtlJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: afterTtlMs,
    });
    assert.equal(resAfterTtl.status, 200);
    assert.equal(certsFetchCount, 3, 'After 10-min TTL expiry, JWKS refresh must run again');

    // 8c. Temporary 503 during forced refresh does not poison cooldown
    clearJwksCache();
    certsFetchCount = 0;
    certsShouldFail = false;
    currentJwksKeys = [key1.publicJwk];

    const resWarmBeforeFail = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resWarmBeforeFail.status, 200);
    assert.equal(certsFetchCount, 1);

    certsShouldFail = true;
    const resRotatedFail = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': rotatedJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs + 5_000,
    });
    assert.equal(resRotatedFail.status, 503);
    assert.equal(certsFetchCount, 2);

    certsShouldFail = false;
    currentJwksKeys = [key1.publicJwk, key2.publicJwk];
    const resRotatedRecovered = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': rotatedJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs + 10_000,
    });
    assert.equal(resRotatedRecovered.status, 200);
    assert.equal(
      certsFetchCount,
      3,
      'Failed forced refresh must NOT lock out retry once JWKS recovers within TTL'
    );

    const resSuppressedAfterSuccess = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': unknownKidJwt1 },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs + 20_000,
    });
    assert.equal(resSuppressedAfterSuccess.status, 401);
    assert.equal(
      certsFetchCount,
      3,
      'After successful forced refresh, subsequent unknown kid within TTL must be suppressed'
    );

    // 9. JWKS fetch failure -> Fail-Closed 503
    clearJwksCache();
    certsShouldFail = true;
    const resCertsFail = await onRequestGet({
      request: new Request('https://smart-closet-djw.pages.dev/api/bootstrap-config', {
        headers: { 'Cf-Access-Jwt-Assertion': validUserJwt },
      }),
      env: baseEnv,
      fetchFn: mockFetch,
      nowMs: fixedNowMs,
    });
    assert.equal(resCertsFail.status, 503);
    assert.equal((await resCertsFail.json()).ok, false);
  });

  test('TC 14: bootstrap trigger condition & GAS initial pull imageFolderId SSOT sync', () => {
    const shouldBootstrap = (cfg) => {
      return !cfg.webAppUrl?.trim() || !cfg.secretToken?.trim();
    };

    assert.equal(shouldBootstrap({ webAppUrl: '', secretToken: '' }), true, 'Both empty must trigger');
    assert.equal(shouldBootstrap({ webAppUrl: '', secretToken: 'sc_token' }), true, 'Url empty must trigger');
    assert.equal(shouldBootstrap({ webAppUrl: 'https://...', secretToken: '' }), true, 'Token empty must trigger');
    assert.equal(shouldBootstrap({ webAppUrl: '   ', secretToken: '  ' }), true, 'Whitespace must trigger');
    assert.equal(
      shouldBootstrap({ webAppUrl: 'https://script.google.com/...', secretToken: 'sc_token' }),
      false,
      'Both set must NOT trigger'
    );

    const resolveBootstrapConfig = (prev, data, onlyFillMissing) => {
      const isPairIncomplete = !prev.webAppUrl?.trim() || !prev.secretToken?.trim();
      const shouldReplace = !onlyFillMissing || isPairIncomplete;
      const nextUrl = shouldReplace ? data.webAppUrl : prev.webAppUrl;
      const nextToken = shouldReplace ? data.secretToken : (prev.secretToken ?? '');
      return { webAppUrl: nextUrl, secretToken: nextToken };
    };

    const cloudData = {
      webAppUrl: 'https://script.google.com/.../exec',
      secretToken: 'sc_cloud_secret',
    };
    const migrated = resolveBootstrapConfig(
      { webAppUrl: '', secretToken: 'sc_old_local_token' },
      cloudData,
      true
    );
    assert.equal(migrated.webAppUrl, cloudData.webAppUrl);
    assert.equal(
      migrated.secretToken,
      cloudData.secretToken,
      'Stale local token must be replaced by cloud token when URL is missing'
    );

    const existingPair = { webAppUrl: 'https://custom.gas.url', secretToken: 'sc_custom_token' };
    const preserved = resolveBootstrapConfig(existingPair, cloudData, true);
    assert.equal(preserved.webAppUrl, existingPair.webAppUrl);
    assert.equal(preserved.secretToken, existingPair.secretToken);

    const refreshed = resolveBootstrapConfig(existingPair, cloudData, false);
    assert.equal(refreshed.webAppUrl, cloudData.webAppUrl);
    assert.equal(refreshed.secretToken, cloudData.secretToken);

    const bootstrappedToken = 'sync-token-bootstrap-test';
    const { ss, context } = createGasEnvironment(bootstrappedToken);
    vm.runInContext('setupSpreadsheet()', context);

    const metaSheet = ss.getSheetByName('meta_config');
    metaSheet.appendRow(['imageFolderId', 'drive-folder-server-ssot', new Date().toISOString()]);

    const pullReq = { parameter: { token: bootstrappedToken, action: 'pull' } };
    context.mockPullReq = pullReq;
    const pullRes = JSON.parse(vm.runInContext('doGet(mockPullReq).getContent()', context));

    assert.equal(pullRes.ok, true);
    assert.equal(
      pullRes.imageFolderId,
      'drive-folder-server-ssot',
      'Pull response must contain imageFolderId from meta_config SSOT'
    );

    let localGasConfig = {
      webAppUrl: 'https://script.google.com/macros/s/test/exec',
      secretToken: bootstrappedToken,
      autoSync: true,
      imageFolderId: undefined,
    };

    localGasConfig = {
      ...localGasConfig,
      imageFolderId: pullRes.imageFolderId !== undefined ? pullRes.imageFolderId : localGasConfig.imageFolderId,
    };

    assert.equal(
      localGasConfig.imageFolderId,
      'drive-folder-server-ssot',
      'localGasConfig must be automatically updated with imageFolderId'
    );
  });
});
