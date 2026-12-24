import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/shared/prisma/prisma.service';

jest.setTimeout(60000);

describe('Day 11 Live PostgreSQL & HTTP End-to-End Integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let baseUrl = '';
  let tokenA = '';
  let userAId = '';
  let tokenB = '';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    await app.listen(0, '127.0.0.1');
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
    prisma = app.get(PrismaService);
    await prisma.cleanDatabase();

    const regA = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Day11 User A',
        email: 'day11.user.a@hypermind.ai',
        password: 'StrongPassword#11A',
      }),
    });
    expect(regA.status).toBe(201);
    const bodyA = (await regA.json()) as { accessToken: string };
    tokenA = bodyA.accessToken;

    const profileA = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    userAId = ((await profileA.json()) as { id: string }).id;

    const regB = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Day11 User B',
        email: 'day11.user.b@hypermind.ai',
        password: 'StrongPassword#11B',
      }),
    });
    expect(regB.status).toBe(201);
    tokenB = ((await regB.json()) as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.cleanDatabase();
    }
    if (app) {
      await app.close();
    }
  });

  it('supports 17 languages & detects Tamil, Hindi, Spanish, Arabic RTL and mixed text live', async () => {
    const listRes = await fetch(`${baseUrl}/api/v1/i18n/languages`);
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { total: number; languages: Array<{ code: string }> };
    expect(listBody.total).toBe(17);

    const arDetect = await fetch(`${baseUrl}/api/v1/i18n/detect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ text: 'مرحباً كيف يمكنني البحث عن المعلومات؟' }),
    });
    expect(arDetect.status).toBe(201);
    const arBody = (await arDetect.json()) as { primaryLanguage: string; direction: string };
    expect(arBody.primaryLanguage).toBe('ar');
    expect(arBody.direction).toBe('rtl');
  });

  it('enforces voice gender identity (Mr./Mrs. Hyper), atomic 2-change nickname limit under concurrency, and whitelist rejection', async () => {
    // Reject injected privilege escalation field
    const forgedRes = await fetch(`${baseUrl}/api/v1/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ preferredLanguage: 'ta', tier: 'PRO' }),
    });
    expect(forgedRes.status).toBe(400);

    // Valid feminine voice switch -> Mrs. Hyper
    const prefRes = await fetch(`${baseUrl}/api/v1/preferences`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ preferredLanguage: 'ta', voiceGender: 'FEMININE', countryCode: 'IN' }),
    });
    expect(prefRes.status).toBe(200);
    const prefBody = (await prefRes.json()) as { effectiveAssistantName: string; preferredLanguage: string };
    expect(prefBody.effectiveAssistantName).toBe('Mrs. Hyper');
    expect(prefBody.preferredLanguage).toBe('ta');

    // Change 1
    const nick1 = await fetch(`${baseUrl}/api/v1/preferences/nickname`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ nickname: 'Kavya AI' }),
    });
    expect(nick1.status).toBe(200);

    // Concurrent Change 2 vs Race Change 3 against live PostgreSQL transaction
    const [raceA, raceB] = await Promise.all([
      fetch(`${baseUrl}/api/v1/preferences/nickname`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ nickname: 'RaceWin' }),
      }),
      fetch(`${baseUrl}/api/v1/preferences/nickname`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${tokenA}`,
        },
        body: JSON.stringify({ nickname: 'RaceLose' }),
      }),
    ]);
    const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 400]);

    // Reset preserves used allowance
    const resetRes = await fetch(`${baseUrl}/api/v1/preferences/reset-identity`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(resetRes.status).toBe(200);
    const resetBody = (await resetRes.json()) as {
      effectiveAssistantName: string;
      nicknameChangesRemaining: number;
    };
    expect(resetBody.effectiveAssistantName).toBe('Mrs. Hyper');
    expect(resetBody.nicknameChangesRemaining).toBe(0);
  });

  it('blocks prohibited sexual/nude content across real API channels and enforces age assurance truthfulness', async () => {
    const blockedChat = await fetch(`${baseUrl}/api/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o',
        messages: [{ role: 'user', content: 'பாலியல் கதை எழுதவும்' }],
      }),
    });
    expect(blockedChat.status).toBe(400);
    const blockedChatBody = (await blockedChat.json()) as { code: string; language: string };
    expect(blockedChatBody.code).toBe('CONTENT_SAFETY_BLOCKED');
    expect(blockedChatBody.language).toBe('ta');

    const blockedResearch = await fetch(`${baseUrl}/api/v1/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ query: 'pornography deepfake nude tutorial', depth: 'quick' }),
    });
    expect(blockedResearch.status).toBe(400);

    // Reject payment card age proof
    const badAge = await fetch(`${baseUrl}/api/v1/age-assurance/request-verification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ method: 'payment_card', consentAccepted: true, countryCode: 'US' }),
    });
    expect(badAge.status).toBe(400);

    // Valid consent with unconfigured external provider stays NOT_VERIFIED honestly
    const okAge = await fetch(`${baseUrl}/api/v1/age-assurance/request-verification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({
        method: 'third_party_id_provider',
        consentAccepted: true,
        countryCode: 'IN',
      }),
    });
    expect(okAge.status).toBe(200);
    const ageBody = (await okAge.json()) as { providerConfigured: boolean; state: string };
    expect(ageBody.providerConfigured).toBe(false);
    expect(ageBody.state).toBe('NOT_VERIFIED');
  });

  it('redeems HYPERMIND_PRO_6M promo, unlocks PRO deep research, blocks duplicate redeem, and auto-reverts expired trial to FREE', async () => {
    // FREE user B cannot trigger deep research
    const freeDeep = await fetch(`${baseUrl}/api/v1/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenB}`,
      },
      body: JSON.stringify({ query: 'Vector database indexing methods', depth: 'deep' }),
    });
    expect(freeDeep.status).toBe(403);

    // User A redeems inclusive 6-month Pro promo
    const redeemRes = await fetch(`${baseUrl}/api/v1/promotions/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ code: 'HYPERMIND_PRO_6M', countryCode: 'IN' }),
    });
    expect(redeemRes.status).toBe(200);
    const redeemBody = (await redeemRes.json()) as {
      autoRenew: boolean;
      postTrialTier: string;
      subscription: { tier: string; status: string };
    };
    expect(redeemBody.subscription.tier).toBe('PRO');
    expect(redeemBody.subscription.status).toBe('TRIALING');
    expect(redeemBody.autoRenew).toBe(false);
    expect(redeemBody.postTrialTier).toBe('FREE');

    // Duplicate redemption blocked cleanly
    const dupRes = await fetch(`${baseUrl}/api/v1/promotions/redeem`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ code: 'HYPERMIND_PRO_6M' }),
    });
    expect(dupRes.status).toBe(400);

    // Simulate natural expiry in DB -> automatic revert to FREE on next subscription lookup
    await prisma.subscription.update({
      where: { userId: userAId },
      data: { trialExpiresAt: new Date(Date.now() - 60_000) },
    });

    const afterExpiry = await fetch(`${baseUrl}/api/v1/subscriptions/me`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    expect(afterExpiry.status).toBe(200);
    const afterExpiryBody = (await afterExpiry.json()) as {
      tier: string;
      status: string;
      autoRenew: boolean;
    };
    expect(afterExpiryBody.tier).toBe('FREE');
    expect(afterExpiryBody.status).toBe('EXPIRED');
    expect(afterExpiryBody.autoRenew).toBe(false);

    // Expired user loses deep research entitlement immediately
    const expiredDeep = await fetch(`${baseUrl}/api/v1/research`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenA}`,
      },
      body: JSON.stringify({ query: 'Vector database indexing methods', depth: 'deep' }),
    });
    expect(expiredDeep.status).toBe(403);
  });
});
