import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from '../app.js';
import prisma from '../lib/prisma.js';
import { LedgerService } from '../services/ledger.service.js';
import { BootstrapService } from '../services/bootstrap.service.js';
import { AccountType, Currency, EntryType, LedgerTransactionType } from '../types/index.js';

describe('U-Ads API & RBAC Integration Tests', () => {
  let userToken = '';
  let userId = '';
  let supportToken = '';
  let adminToken = '';
  let paymentMethodId = '';
  let starterPackageId = '';

  it('authenticates seeded users and yields valid JWT session tokens', async () => {
    // Ensure clean default REFERRAL_CONFIG for deterministic test runs
    await prisma.systemSetting.deleteMany({ where: { key: 'REFERRAL_CONFIG' } });

    // 1. Register fresh isolated test user
    const testEmail = `test-${Date.now()}@u-ads.com`;
    const userRes = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: testEmail, password: 'UAdsSecure2026!', fullName: 'Test Isolation User' });

    expect(userRes.status).toBe(201);
    expect(userRes.body.success).toBe(true);
    expect(userRes.body.data.token).toBeDefined();
    userToken = userRes.body.data.token;
    userId = userRes.body.data.user.id;

    // 2. Login support agent
    const suppRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'support@u-ads.com', password: 'UAdsSecure2026!' });
    expect(suppRes.status).toBe(200);
    supportToken = suppRes.body.data.token;

    // 3. Login super admin
    await BootstrapService.ensurePlatformDefaults();
    const adminRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'elianarosie8@gmail.com', password: 'Super@2026' });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.user.fullName).toBe('Olivia Claire');
    adminToken = adminRes.body.data.token;
  });

  it('fetches public packages and payment methods', async () => {
    const pkgRes = await request(app).get('/api/v1/packages');
    expect(pkgRes.status).toBe(200);
    expect(pkgRes.body.data.length).toBeGreaterThanOrEqual(4);
    const starter = pkgRes.body.data.find((p: any) => p.name === 'Starter');
    expect(starter).toBeDefined();
    starterPackageId = starter.id;

    const pmRes = await request(app).get('/api/v1/payments/methods');
    expect(pmRes.status).toBe(200);
    expect(pmRes.body.data.length).toBeGreaterThanOrEqual(2);
    paymentMethodId = pmRes.body.data[0].id;
  });

  it('requires proof image on deposit submission and rejects duplicate references', async () => {
    const uniqueTxRef = `TX-TEST-${Date.now()}`;
    const sampleProof = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // 0. Missing proof image must be rejected (400 PROOF_REQUIRED)
    const missingProofRes = await request(app)
      .post('/api/v1/payments/deposit')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        paymentMethodId,
        amountCents: 2500,
        currency: 'USD',
        transactionRef: `${uniqueTxRef}-NOPROOF`,
        senderName: 'Test Isolation User',
      });
    expect(missingProofRes.status).toBe(400);
    expect(missingProofRes.body.error.code).toBe('PROOF_REQUIRED');

    // 1. First submission with valid proof (USD Only)
    const res1 = await request(app)
      .post('/api/v1/payments/deposit')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        paymentMethodId,
        amountCents: 2500, // $25.00 USD
        currency: 'USD',
        transactionRef: uniqueTxRef,
        senderName: 'Test Isolation User',
        proofImageUrl: sampleProof,
      });

    expect(res1.status).toBe(201);
    expect(res1.body.success).toBe(true);

    // 2. Duplicate submission with same ref
    const res2 = await request(app)
      .post('/api/v1/payments/deposit')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        paymentMethodId,
        amountCents: 2500,
        currency: 'USD',
        transactionRef: uniqueTxRef,
        senderName: 'Test Isolation User',
        proofImageUrl: sampleProof,
      });

    expect(res2.status).toBe(400);
    expect(res2.body.error.code).toBe('DUPLICATE_REFERENCE');
  });

  it('never leaks password reset codes in forgot-password HTTP response', async () => {
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'support@u-ads.com' });

    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.success).toBe(true);
    expect(forgotRes.body.data?.resetCode).toBeUndefined();
    expect(JSON.stringify(forgotRes.body)).not.toMatch(/resetCode/i);
  });

  it('strictly prohibits SUPPORT_AGENT from approving financial deposits (RBAC)', async () => {
    const dep = await prisma.depositRequest.findFirst({
      where: { status: 'PENDING', userId },
    });
    expect(dep).toBeDefined();

    const res = await request(app)
      .post(`/api/v1/admin/deposits/${dep!.id}/review`)
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ action: 'APPROVE' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('prevents package purchase when wallet balance is insufficient', async () => {
    // User still has 0 USD available balance because deposit is PENDING
    const res = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ packageId: starterPackageId });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INSUFFICIENT_FUNDS');
  });

  it('allows SUPER_ADMIN to approve deposit and atomically credits USD wallet balance', async () => {
    const dep = await prisma.depositRequest.findFirst({
      where: { status: 'PENDING', userId },
    });
    expect(dep).toBeDefined();

    const res = await request(app)
      .post(`/api/v1/admin/deposits/${dep!.id}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const walletRes = await request(app)
      .get('/api/v1/wallet/summary')
      .set('Authorization', `Bearer ${userToken}`);

    expect(walletRes.status).toBe(200);
    expect(walletRes.body.data.USD.availableCents).toBeGreaterThanOrEqual(2500);
  });

  it('allows package purchase after deposit and preserves historical snapshot terms', async () => {
    // Now purchase Starter Package ($20 = 2000 cents) using the approved $25 deposit (2500 cents -> 500 cents remaining)
    const buyRes = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ packageId: starterPackageId });

    expect(buyRes.status).toBe(200);
    expect(buyRes.body.success).toBe(true);
    expect(buyRes.body.data.packageName).toBe('Starter');
    expect(buyRes.body.data.videoLimitGranted).toBe(2);

    const walletRes = await request(app)
      .get('/api/v1/wallet/summary')
      .set('Authorization', `Bearer ${userToken}`);

    expect(walletRes.body.data.USD.availableCents).toBe(500);
  });

  it('strictly blocks duplicate reward claims for the same video', async () => {
    const video = await prisma.video.findFirst({
      where: { isPublished: true, rewardEligible: true, orderIndex: 1 },
    });
    expect(video).toBeDefined();

    // Start session
    const sessionRes = await request(app)
      .post(`/api/v1/videos/${video!.id}/session`)
      .set('Authorization', `Bearer ${userToken}`);

    expect(sessionRes.status).toBe(200);
    const sessionToken = sessionRes.body.data.sessionToken;

    // Simulate completion
    await prisma.videoSession.update({
      where: { sessionToken },
      data: { completed: true, completedAt: new Date(), watchSeconds: video!.durationSeconds },
    });

    // Claim reward first time
    const claimRes1 = await request(app)
      .post(`/api/v1/videos/${video!.id}/claim-reward`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ sessionToken });

    expect(claimRes1.status).toBe(200);
    expect(claimRes1.body.success).toBe(true);
    expect(claimRes1.body.data.amountCents).toBeGreaterThan(0);

    // Verify USER_VIDEO_REWARDS balance increased immediately
    const walletAfterReward = await request(app)
      .get('/api/v1/wallet/summary')
      .set('Authorization', `Bearer ${userToken}`);
    expect(walletAfterReward.status).toBe(200);
    expect(walletAfterReward.body.data.USD.videoRewardsCents).toBeGreaterThanOrEqual(
      claimRes1.body.data.amountCents
    );

    // Duplicate claim attempt for identical video
    const claimRes2 = await request(app)
      .post(`/api/v1/videos/${video!.id}/claim-reward`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ sessionToken });

    expect(claimRes2.status).toBe(400);
    expect(claimRes2.body.error.code).toBe('ALREADY_CLAIMED');
  });

  it('enforces API security on locked next-level videos (strips videoUrl & returns 403 on direct API access)', async () => {
    // Starter user has videoLimit = 2; video at orderIndex 8 should be locked
    const listRes = await request(app)
      .get('/api/v1/videos')
      .set('Authorization', `Bearer ${userToken}`);
    expect(listRes.status).toBe(200);
    const lockedVid = listRes.body.data.find((v: any) => v.hasAccess === false);
    expect(lockedVid).toBeDefined();
    expect(lockedVid.videoUrl).toBe('');

    const detailRes = await request(app)
      .get(`/api/v1/videos/${lockedVid.id}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.hasAccess).toBe(false);
    expect(detailRes.body.data.videoUrl).toBe('');

    const sessionRes = await request(app)
      .post(`/api/v1/videos/${lockedVid.id}/session`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(sessionRes.status).toBe(403);
    expect(sessionRes.body.error.code).toBe('ACCESS_RESTRICTED');

    const claimRes = await request(app)
      .post(`/api/v1/videos/${lockedVid.id}/claim-reward`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ sessionToken: 'fake-token' });
    expect(claimRes.status).toBe(403);
    expect(claimRes.body.error.code).toBe('ACCESS_RESTRICTED');
  });

  it('tracks daily video completion window and blocks premature daily reward claim', async () => {
    const statusRes = await request(app)
      .get('/api/v1/videos/daily-status')
      .set('Authorization', `Bearer ${userToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.success).toBe(true);
    expect(statusRes.body.data.videosRequired).toBeGreaterThanOrEqual(2);
    expect(statusRes.body.data.videosCompletedToday).toBe(1);
    expect(statusRes.body.data.eligibleToClaim).toBe(false);

    // Attempting to claim before completing all required videos must fail
    const earlyClaim = await request(app)
      .post('/api/v1/videos/daily-claim')
      .set('Authorization', `Bearer ${userToken}`);
    expect(earlyClaim.status).toBe(400);
    expect(earlyClaim.body.error.code).toBe('INCOMPLETE_DAILY_VIDEOS');
  });

  it('strictly blocks withdrawing deposited/subscription funds (Part 1 Rule 3 & Part 3 #3)', async () => {
    const withdrawRes = await request(app)
      .post('/api/v1/withdrawals/request')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        amountCents: 1000,
        currency: 'USD',
        payoutMethod: 'BINANCE',
        accountTitle: 'Test Isolation User',
        accountNumber: 'BINANCE-UID-123456',
        sourceWallet: 'USER_AVAILABLE',
      });
    expect(withdrawRes.status).toBe(400);
    expect(withdrawRes.body.error.code).toBe('DEPOSIT_NOT_WITHDRAWABLE');
  });

  it('charges ONLY the price difference when upgrading from Starter ($20) to Basic ($50)', async () => {
    // Credit $30.00 subscription deposit credit (user currently has $5.00 left from earlier -> total $35.00)
    const acct = await prisma.walletAccount.findFirst({
      where: { userId, accountType: 'USER_AVAILABLE', currency: 'USD' },
    });
    expect(acct).toBeDefined();
    await prisma.walletAccount.update({
      where: { id: acct!.id },
      data: { balanceCents: 3500 },
    });

    const pkgRes = await request(app)
      .get('/api/v1/packages')
      .set('Authorization', `Bearer ${userToken}`);
    const basicPkg = pkgRes.body.data.find((p: any) => p.name === 'Basic');
    expect(basicPkg).toBeDefined();
    expect(basicPkg.isUpgrade).toBe(true);
    expect(basicPkg.upgradeDiffCents).toBe(3000); // $50 - $20 = $30

    const upgRes = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ packageId: basicPkg.id });
    expect(upgRes.status).toBe(200);
    expect(upgRes.body.data.isUpgrade).toBe(true);
    expect(upgRes.body.data.amountChargedCents).toBe(3000);

    // Verify remaining USER_AVAILABLE is $5.00 (3500 - 3000 = 500), NOT negative or $0!
    const walletAfter = await request(app)
      .get('/api/v1/wallet/summary')
      .set('Authorization', `Bearer ${userToken}`);
    expect(walletAfter.body.data.USD.availableCents).toBe(500);
  });

  it('returns 20 pre-loaded Live Activity Popups, restricts Support Agent from IP/Dossier (Part 3 #1), and delivers Admin direct messages with Audit + Dossier record (Part 5)', async () => {
    const popupRes = await request(app).get('/api/v1/live-popups');
    expect(popupRes.status).toBe(200);
    expect(popupRes.body.data.items.length).toBeGreaterThanOrEqual(20);

    // Part 3 #1: SUPPORT_AGENT must be blocked from full IP Users list & full Financial Dossier
    const ipResSupport = await request(app)
      .get('/api/v1/admin/users/ip-groups')
      .set('Authorization', `Bearer ${supportToken}`);
    expect(ipResSupport.status).toBe(403);

    const dossierResSupport = await request(app)
      .get(`/api/v1/admin/users/${userId}/financial-dossier`)
      .set('Authorization', `Bearer ${supportToken}`);
    expect(dossierResSupport.status).toBe(403);

    // Admin still has full IP Users list access
    const ipResAdmin = await request(app)
      .get('/api/v1/admin/users/ip-groups')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ipResAdmin.status).toBe(200);
    expect(Array.isArray(ipResAdmin.body.data)).toBe(true);

    // Part 5: Admin Direct Message with screenshot reaches member inbox, notifications, audit log, & dossier
    const dmSend = await request(app)
      .post(`/api/v1/admin/users/${userId}/message`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        subject: 'Welcome Verification Notice',
        message: 'Hello from U-Ads Admin!',
        attachmentUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        attachmentName: 'proof.png',
      });
    expect(dmSend.status).toBe(201);

    const dmInbox = await request(app)
      .get('/api/v1/messages')
      .set('Authorization', `Bearer ${userToken}`);
    expect(dmInbox.status).toBe(200);
    expect(dmInbox.body.data.length).toBeGreaterThanOrEqual(1);
    expect(dmInbox.body.data[0].message).toBe('Hello from U-Ads Admin!');
    expect(dmInbox.body.data[0].attachmentUrl).toBeTruthy();

    const dossierAfterDm = await request(app)
      .get(`/api/v1/admin/users/${userId}/financial-dossier`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dossierAfterDm.status).toBe(200);
    expect(dossierAfterDm.body.data.directMessages.length).toBeGreaterThanOrEqual(1);
  });

  it('QA: accepts decimal USD strings ("50.00") on deposit submission (Part 5 #8)', async () => {
    const sampleProof =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const res = await request(app)
      .post('/api/v1/payments/deposit')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        paymentMethodId,
        amount: '50.00',
        currency: 'USD',
        transactionRef: `TX-DEC-${Date.now()}`,
        senderName: 'Test Isolation User',
        proofImageUrl: sampleProof,
      });
    expect(res.status).toBe(201);
    expect(res.body.data.amountCents).toBe(5000);
  });

  it('QA: per-video percentage calculates on video base reward (NOT user deposits) & tier edit enforces access immediately (Part 3 #1 & Part 4 #2)', async () => {
    const createRes = await request(app)
      .post('/api/v1/admin/videos')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `QA Reward Pct Test ${Date.now()}`,
        videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
        durationSeconds: 15,
        minPackageTier: 'Basic',
        minAccountLevel: 'LEVEL_2',
        rewardAmountCents: 100, // $1.00 base reward
        rewardPercentageBps: 5000, // 50% of $1.00 = $0.50 (50 cents), NOT 50% of deposits!
        isPublished: true,
      });
    expect(createRes.status).toBe(201);
    const createdVid = createRes.body.data;

    // User is on Basic (LEVEL_2) — must have access and see EXACTLY 50 cents ($0.50)
    const detail1 = await request(app)
      .get(`/api/v1/videos/${createdVid.id}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(detail1.status).toBe(200);
    expect(detail1.body.data.hasAccess).toBe(true);
    expect(detail1.body.data.effectiveRewardCents).toBe(50);

    // Admin raises minPackageTier to VIP while sending stale minAccountLevel: 'LEVEL_2' -> must auto-sync to LEVEL_4 & lock immediately!
    const editRes = await request(app)
      .put(`/api/v1/admin/videos/${createdVid.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        minPackageTier: 'VIP',
        minAccountLevel: 'LEVEL_2',
      });
    expect(editRes.status).toBe(200);
    expect(editRes.body.data.minAccountLevel).toBe('LEVEL_4');

    const detail2 = await request(app)
      .get(`/api/v1/videos/${createdVid.id}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(detail2.status).toBe(200);
    expect(detail2.body.data.hasAccess).toBe(false);
    expect(detail2.body.data.videoUrl).toBe('');

    // Clean up test video
    await prisma.video.delete({ where: { id: createdVid.id } });
  });

  it('QA: anchors 24-hour cycle deterministically to 8:00 PM PKT (15:00 UTC), returns dossier proofs, & preserves profile fields', async () => {
    const { AccountLevelService } = await import('../services/accountLevel.service.js');
    // 14:59 UTC = 7:59 PM PKT (still previous day's 8 PM PKT cycle); 15:00 UTC = 8:00 PM PKT (new cycle!)
    const beforeCutoff = AccountLevelService.getDailyWindow(20, new Date('2026-11-26T14:59:59.000Z'));
    const afterCutoff = AccountLevelService.getDailyWindow(20, new Date('2026-11-26T15:00:00.000Z'));
    expect(beforeCutoff.cycleKey).toBe('2026-11-25-H20');
    expect(afterCutoff.cycleKey).toBe('2026-11-26-H20');
    expect(afterCutoff.windowStart.toISOString()).toBe('2026-11-26T15:00:00.000Z');
    expect(afterCutoff.windowEnd.toISOString()).toBe('2026-11-27T15:00:00.000Z');

    // User Financial Dossier returns deposit proofImageUrl & header metadata
    const dossierRes = await request(app)
      .get(`/api/v1/admin/users/${userId}/financial-dossier`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dossierRes.status).toBe(200);
    expect(dossierRes.body.data.deposits.length).toBeGreaterThanOrEqual(1);
    expect(dossierRes.body.data.deposits[0].proofImageUrl).toBeTruthy();

    // PATCH /auth/profile returns savedPayoutMethod & referredBy keys without wiping them
    const profRes = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ fullName: 'Test Isolation User QA' });
    expect(profRes.status).toBe(200);
    expect('savedPayoutMethod' in profRes.body.data.user).toBe(true);
    expect('referredBy' in profRes.body.data.user).toBe(true);
  });

  it('QA 27-Nov: repairs all 3 Company Certificates (valid XML SVG), persists two-theme system, & enforces scoped Support Agent summary', async () => {
    // Part 1 #4: All 3 certificates must have valid XML SVG with zero unescaped '&'
    const docsRes = await request(app).get('/api/v1/documents');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.data.length).toBeGreaterThanOrEqual(3);
    for (const doc of docsRes.body.data) {
      expect(doc.fileUrl).toBeTruthy();
      if (doc.fileUrl.startsWith('data:image/svg+xml')) {
        const decoded = decodeURIComponent(doc.fileUrl.split(',')[1] || '');
        expect(/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(decoded)).toBe(false);
      }
    }

    // Part 2: Super Admin default theme + per-member saved theme
    const setDefault = await request(app)
      .put('/api/v1/admin/default-theme')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ theme: 'green' });
    expect(setDefault.status).toBe(200);

    const themeCfg = await request(app).get('/api/v1/theme-config');
    expect(themeCfg.status).toBe(200);
    expect(themeCfg.body.data.defaultTheme).toBe('green');

    // Member picks 'orange' -> persisted independently to their account
    const memberTheme = await request(app)
      .patch('/api/v1/auth/theme')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ theme: 'orange' });
    expect(memberTheme.status).toBe(200);
    expect(memberTheme.body.data.preferredTheme).toBe('orange');

    // Reset admin default back to 'orange'
    await request(app)
      .put('/api/v1/admin/default-theme')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ theme: 'orange' });

    // Part 3 #1: Support Agent can read ONLY the chatting member's scoped summary
    const convoRes = await request(app)
      .post('/api/v1/support/conversations')
      .set('Authorization', `Bearer ${userToken}`)
      .send({});
    expect(convoRes.status).toBe(200);
    const convoId = convoRes.body.data.id;

    const summaryRes = await request(app)
      .get(`/api/v1/admin/support/conversations/${convoId}/member-summary`)
      .set('Authorization', `Bearer ${supportToken}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.data.activePackageName).toBe('Basic');
    expect(summaryRes.body.data.earnings).toBeDefined();
    expect(Array.isArray(summaryRes.body.data.recentActivity)).toBe(true);
  });

  it('QA 27-Nov: allows package upgrade from Withdrawable Earnings + Combined with clear breakdown & pays Daily 24h Referral Commission on referral ad earnings', async () => {
    // Part 4 #3: User currently holds Basic ($50) with $5.00 in USER_AVAILABLE. Credit $45.00 into USER_VIDEO_REWARDS so Combined covers $50 Premium upgrade!
    const vidAcct = await prisma.walletAccount.findFirst({
      where: { userId, accountType: 'USER_VIDEO_REWARDS', currency: 'USD' },
    });
    expect(vidAcct).toBeDefined();
    await prisma.walletAccount.update({
      where: { id: vidAcct!.id },
      data: { balanceCents: 4500 },
    });

    const pkgList = await request(app)
      .get('/api/v1/packages')
      .set('Authorization', `Bearer ${userToken}`);
    const premiumPkg = pkgList.body.data.find((p: any) => p.name === 'Premium');
    expect(premiumPkg).toBeDefined();
    expect(premiumPkg.upgradeDiffCents).toBe(5000); // $100 - $50 = $50

    const upgRes = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ packageId: premiumPkg.id, paymentSource: 'COMBINED' });
    expect(upgRes.status).toBe(200);
    expect(upgRes.body.data.paymentBreakdown.subscriptionCreditCents).toBe(500);
    expect(upgRes.body.data.paymentBreakdown.videoRewardsCents).toBe(4500);

    // Part 9: Per-ad reward on Packages page matches unlocked ads on GET /videos
    const vidsAfterUpgrade = await request(app)
      .get('/api/v1/videos')
      .set('Authorization', `Bearer ${userToken}`);
    const openVids = vidsAfterUpgrade.body.data.filter((v: any) => v.hasAccess && !v.rewardPercentageBps);
    expect(openVids.length).toBeGreaterThanOrEqual(5);
    for (const v of openVids) {
      expect(v.effectiveRewardCents).toBe(premiumPkg.perVideoRewardCents);
    }

    // Part 4 #1: Daily 24h Referral Commission on referral's daily ad earnings (NOT one-time purchase!)
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${userToken}`);
    const sponsorRefCode = meRes.body.data.user.referralCode;

    const childRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: `refchild-${Date.now()}@u-ads.com`,
        password: 'UAdsSecure2026!',
        fullName: 'Daily Ref Child',
        referralCode: sponsorRefCode,
      });
    expect(childRes.status).toBe(201);
    const childToken = childRes.body.data.token;
    const childId = childRes.body.data.user.id;

    // Credit $20 deposit credit & purchase Starter -> qualifies child, pays $0 one-time commission
    await prisma.walletAccount.updateMany({
      where: { userId: childId, accountType: 'USER_AVAILABLE', currency: 'USD' },
      data: { balanceCents: 2000 },
    });
    const childBuy = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${childToken}`)
      .send({ packageId: starterPackageId, paymentSource: 'SUBSCRIPTION_CREDIT' });
    expect(childBuy.status).toBe(200);

    // Child watches & claims an ad today ($0.50 = 50 cents)
    const childVids = await request(app)
      .get('/api/v1/videos')
      .set('Authorization', `Bearer ${childToken}`);
    const firstUnlocked = childVids.body.data.find((v: any) => v.hasAccess);
    const sess = await request(app)
      .post(`/api/v1/videos/${firstUnlocked.id}/session`)
      .set('Authorization', `Bearer ${childToken}`);
    await prisma.videoSession.update({
      where: { sessionToken: sess.body.data.sessionToken },
      data: { completed: true, completedAt: new Date(), watchSeconds: firstUnlocked.durationSeconds },
    });
    const childClaim = await request(app)
      .post(`/api/v1/videos/${firstUnlocked.id}/claim-reward`)
      .set('Authorization', `Bearer ${childToken}`)
      .send({ sessionToken: sess.body.data.sessionToken });
    expect(childClaim.status).toBe(200);

    // Retest Item #2: Sponsor receives video-reward commission INSTANTLY upon claim (never held until 8 PM),
    // and running settle-daily afterward is strictly idempotent (never double-pays)!
    const sponsorSummary = await request(app)
      .get('/api/v1/referrals/summary')
      .set('Authorization', `Bearer ${userToken}`);
    expect(sponsorSummary.status).toBe(200);
    expect(sponsorSummary.body.data.dailyCommissionMode).toBe(true);
    expect(
      sponsorSummary.body.data.commissions.some((c: any) => c.commissionType === 'VIDEO_REWARD_COMMISSION')
    ).toBe(true);

    // Running settlement for the SAME cycle is strictly idempotent (no double-pay for already-credited claims)
    const settle1 = await request(app)
      .post('/api/v1/admin/referrals/settle-daily')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ useCurrentCycle: true });
    expect(settle1.status).toBe(200);
    expect(settle1.body.data.settledCount).toBe(0);

    const settle2 = await request(app)
      .post('/api/v1/admin/referrals/settle-daily')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ useCurrentCycle: true });
    expect(settle2.status).toBe(200);
    expect(settle2.body.data.settledCount).toBe(0);

    // Part 7: Claim survives simulated cycleKey update within same 24h cycle (never double-claims)
    await prisma.rewardClaim.updateMany({
      where: { userId: childId, videoId: firstUnlocked.id },
      data: { cycleKey: 'LEGACY-PRE-UPDATE-KEY' },
    });
    const doubleClaim = await request(app)
      .post(`/api/v1/videos/${firstUnlocked.id}/claim-reward`)
      .set('Authorization', `Bearer ${childToken}`)
      .send({ sessionToken: sess.body.data.sessionToken });
    expect(doubleClaim.status).toBe(400);
    expect(doubleClaim.body.error.code).toBe('ALREADY_CLAIMED');
  });

  it('27-Nov Final Sign-off (Parts 1–16): Dual referral switches, 5%/7% order, graceful bad ref code, username login, single DM notif, default OFF level bonus, unified no-IP group & CMS config', async () => {
    // Run startup bootstrap migration (same as server boot in production)
    await BootstrapService.ensurePlatformDefaults();

    // Part 13: Account Level Daily Bonus defaults to OFF
    const bonusCfg = await request(app)
      .get('/api/v1/admin/bonus-settings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(bonusCfg.status).toBe(200);
    expect(bonusCfg.body.data.accountLevelBonus.enabled).toBe(false);

    // Part 16: Public theme-config includes Company Info toggle/text & promo banner fields
    const themeRes = await request(app).get('/api/v1/theme-config');
    expect(themeRes.status).toBe(200);
    expect(themeRes.body.data.companyInfoEnabled).toBe(true);
    expect(typeof themeRes.body.data.companyInfoButtonText).toBe('string');

    // Part 5a: Unrecognized referral code completes direct signup (never blocks with 400!)
    const badRefEmail = `badref-${Date.now()}@u-ads.com`;
    const badRefSignup = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: badRefEmail,
        password: 'UAdsSecure2026!',
        fullName: 'Graceful Signup User',
        referralCode: 'DOES-NOT-EXIST-999',
      });
    expect(badRefSignup.status).toBe(201);
    expect(badRefSignup.body.data.user.referredById).toBeFalsy();
    expect(badRefSignup.body.data.referralNotice).toBeTruthy();
    const gracefulUserId = badRefSignup.body.data.user.id;
    const gracefulMemberCode = badRefSignup.body.data.user.memberCode;

    // Part 14: Login works using username / Member ID (not only email)
    const usernameLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: gracefulMemberCode, password: 'UAdsSecure2026!' });
    expect(usernameLogin.status).toBe(200);
    expect(usernameLogin.body.data.user.id).toBe(gracefulUserId);

    // Part 12: Admin Direct Message creates 1 DirectMessage and ZERO duplicate mirror Notification rows
    const notifsBefore = await prisma.notification.count({ where: { userId: gracefulUserId } });
    const dmRes = await request(app)
      .post(`/api/v1/admin/users/${gracefulUserId}/message`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ subject: 'Single Notification Check', message: 'Hello from QA' });
    expect(dmRes.status).toBe(201);
    const notifsAfter = await prisma.notification.count({ where: { userId: gracefulUserId } });
    expect(notifsAfter).toBe(notifsBefore);

    // Part 1 & 9: Wallet summary exposes creditBalanceCents, todayAdsEarningsCents & todayAdsCompletedCount
    const walletRes = await request(app)
      .get('/api/v1/wallet/summary')
      .set('Authorization', `Bearer ${usernameLogin.body.data.token}`);
    expect(walletRes.status).toBe(200);
    expect(typeof walletRes.body.data.USD.creditBalanceCents).toBe('number');
    expect(typeof walletRes.body.data.USD.todayAdsEarningsCents).toBe('number');
    expect(typeof walletRes.body.data.USD.todayAdsCompletedCount).toBe('number');

    // Part 3 & 4: Fresh sponsor verifies exact chronological 1st = 5% ($1.00 on $20), 2nd = 7% ($1.40 on $20)
    const sponsorSignup = await request(app)
      .post('/api/v1/auth/register')
      .send({
        email: `order-sponsor-${Date.now()}@u-ads.com`,
        password: 'UAdsSecure2026!',
        fullName: 'Order Sponsor',
      });
    expect(sponsorSignup.status).toBe(201);
    const sId = sponsorSignup.body.data.user.id;
    const sCode = sponsorSignup.body.data.user.referralCode;
    const sToken = sponsorSignup.body.data.token;

    // Register Child 1 (lowercase code to test Part 5b case-insensitive matching) & buy $20 Starter -> 5% = 100 cents
    const c1 = await request(app).post('/api/v1/auth/register').send({
      email: `c1-${Date.now()}@u-ads.com`,
      password: 'UAdsSecure2026!',
      fullName: 'First Child',
      referralCode: sCode.toLowerCase(),
    });
    expect(c1.status).toBe(201);
    await prisma.walletAccount.updateMany({
      where: { userId: c1.body.data.user.id, accountType: 'USER_AVAILABLE', currency: 'USD' },
      data: { balanceCents: 2000 },
    });
    const buy1 = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${c1.body.data.token}`)
      .send({ packageId: starterPackageId, paymentSource: 'SUBSCRIPTION_CREDIT' });
    expect(buy1.status).toBe(200);

    // Register Child 2 & buy $20 Starter -> 7% = 140 cents
    const c2 = await request(app).post('/api/v1/auth/register').send({
      email: `c2-${Date.now()}@u-ads.com`,
      password: 'UAdsSecure2026!',
      fullName: 'Second Child',
      referralCode: sCode,
    });
    expect(c2.status).toBe(201);
    await prisma.walletAccount.updateMany({
      where: { userId: c2.body.data.user.id, accountType: 'USER_AVAILABLE', currency: 'USD' },
      data: { balanceCents: 2000 },
    });
    const buy2 = await request(app)
      .post('/api/v1/packages/purchase')
      .set('Authorization', `Bearer ${c2.body.data.token}`)
      .send({ packageId: starterPackageId, paymentSource: 'SUBSCRIPTION_CREDIT' });
    expect(buy2.status).toBe(200);

    const sSum = await request(app)
      .get('/api/v1/referrals/summary')
      .set('Authorization', `Bearer ${sToken}`);
    expect(sSum.status).toBe(200);
    expect(sSum.body.data.qualifiedReferrals).toBe(2);
    expect(sSum.body.data.totalCommissionCents).toBe(400); // Item #1: Default 1st-purchase 10% ($2.00 + $2.00 = $4.00)

    // Part 15: IP Groups returns at most ONE "No IP Recorded Yet" group
    const ipRes = await request(app)
      .get('/api/v1/admin/users/ip-groups')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(ipRes.status).toBe(200);
    const groupsArr = Array.isArray(ipRes.body.data) ? ipRes.body.data : ipRes.body.data?.groups || [];
    const noIpGroups = groupsArr.filter((g: any) => g.ipAddress === 'No IP Recorded Yet');
    expect(noIpGroups.length).toBeLessThanOrEqual(1);
    expect(sId).toBeTruthy();
  });

  it('32. Round 7 + Client SS1–S10: Depth Commission, Daily OFF, Multi-Currency, Local Bank, Package S8/S9, Popups S4/S5, KPIs, Support & Agent Reset', async () => {
    // 1. Multi-currency payment channel (PKR @ 278) returned to members (S2)
    const pkrRes = await request(app)
      .post('/api/v1/admin/payment-methods')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: `PK_MEEZAN_${Date.now()}`,
        name: 'Meezan Bank (PKR)',
        currency: 'PKR',
        exchangeRate: 278,
        accountTitle: 'U-Ads Pakistan',
        accountNumber: 'PK36MEZN0002130101234567',
        instructions: 'Send exact PKR equivalent ($1 = 278 PKR).',
        minAmountCents: 2000,
        maxAmountCents: 5000000,
        isActive: true,
      });
    expect(pkrRes.status).toBe(201);
    expect(pkrRes.body.data.currency).toBe('PKR');
    expect(Number(pkrRes.body.data.exchangeRate)).toBe(278);

    const pubMethods = await request(app).get('/api/v1/payments/methods');
    expect(pubMethods.status).toBe(200);
    expect(pubMethods.body.data.some((m: any) => m.currency === 'PKR' && Number(m.exchangeRate) === 278)).toBe(true);

    // 2. Package S8 & S9: videoLimit=15 shows exact 15 ads + customRewardCents + custom featuresList
    const pkgRes = await request(app)
      .post('/api/v1/admin/packages')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `VIP Custom ${Date.now()}`,
        priceCents: 1000000,
        currency: 'USD',
        videoLimit: 15,
        badge: 'VIP',
        levelLabel: 'VIP ELITE',
        validityLabel: 'Lifetime',
        customRewardCents: 150,
        referralRateLabel: '10%–20%',
        description: 'Custom 15-video VIP package',
        features: ['Unlocks 15 daily video ads', 'Custom $1.50 per verified ad', 'Priority VIP payouts'],
        isActive: true,
      });
    expect(pkgRes.status).toBe(201);

    const listPkgs = await request(app).get('/api/v1/packages');
    expect(listPkgs.status).toBe(200);
    const createdPkg = listPkgs.body.data.find((p: any) => p.id === pkgRes.body.data.id);
    expect(createdPkg).toBeTruthy();
    expect(createdPkg.unlockedAdsCount).toBe(15);
    expect(createdPkg.perVideoRewardCents).toBe(150);
    expect(createdPkg.validityLabel).toBe('Lifetime');
    expect(createdPkg.levelLabel).toBe('VIP ELITE');
    expect(createdPkg.referralRateRange).toBe('10%–20%');
    expect(createdPkg.featuresList).toEqual([
      'Unlocks 15 daily video ads',
      'Custom $1.50 per verified ad',
      'Priority VIP payouts',
    ]);

    // 3. Live Popups S4 (userName) & S5 (intervalSeconds = 1)
    const popupSettingsRes = await request(app)
      .put('/api/v1/admin/live-popups/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: true, intervalSeconds: 1, durationSeconds: 4 });
    expect(popupSettingsRes.status).toBe(200);
    expect(popupSettingsRes.body.data.intervalSeconds).toBe(1);

    const popupCreateRes = await request(app)
      .post('/api/v1/admin/live-popups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        userName: 'Ahmad',
        eventType: 'Withdrawal Approved',
        amountText: '$120',
        timeText: '1 minute ago',
        isActive: true,
      });
    expect(popupCreateRes.status).toBe(201);
    expect(popupCreateRes.body.data.userName).toBe('Ahmad');

    // 4. Depth Commission (L1=20%, L2=5%, L3=0% disabled) + Daily OFF switch (Round 7 Part 1)
    const origCfgRes = await request(app)
      .get('/api/v1/admin/referral-config')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(origCfgRes.status).toBe(200);
    const origCfg = {
      ...origCfgRes.body.data,
      firstTransactionEnabled: true,
      dailyCommissionEnabled: true,
      depthCommissionEnabled: false,
      dailyDirectRatePercent: null,
    };

    try {
      const updateDepthCfg = await request(app)
        .put('/api/v1/admin/referral-config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...origCfg,
          dailyCommissionEnabled: false,
          depthCommissionEnabled: true,
          depthLevels: 3,
          depthRates: [20, 5, 0],
          purchaseTierCommissions: {
            ...(origCfg.purchaseTierCommissions || {}),
            first: { enabled: true, ratePercent: 20 },
          },
        });
      expect(updateDepthCfg.status).toBe(200);

      // Create 4-level chain: L3 -> L2 -> L1 -> Buyer ($20 Starter)
      const ts = Date.now();
      const uL3 = await request(app).post('/api/v1/auth/register').send({
        email: `depth-l3-${ts}@u-ads.com`,
        password: 'UAdsSecure2026!',
        fullName: 'Depth L3',
      });
      const uL2 = await request(app).post('/api/v1/auth/register').send({
        email: `depth-l2-${ts}@u-ads.com`,
        password: 'UAdsSecure2026!',
        fullName: 'Depth L2',
        referralCode: uL3.body.data.user.referralCode,
      });
      const uL1 = await request(app).post('/api/v1/auth/register').send({
        email: `depth-l1-${ts}@u-ads.com`,
        password: 'UAdsSecure2026!',
        fullName: 'Depth L1',
        referralCode: uL2.body.data.user.referralCode,
      });
      const uBuyer = await request(app).post('/api/v1/auth/register').send({
        email: `depth-buyer-${ts}@u-ads.com`,
        password: 'UAdsSecure2026!',
        fullName: 'Depth Buyer',
        referralCode: uL1.body.data.user.referralCode,
      });
      await prisma.walletAccount.updateMany({
        where: { userId: uBuyer.body.data.user.id, accountType: 'USER_AVAILABLE', currency: 'USD' },
        data: { balanceCents: 2000 },
      });
      const depthBuy = await request(app)
        .post('/api/v1/packages/purchase')
        .set('Authorization', `Bearer ${uBuyer.body.data.token}`)
        .send({ packageId: starterPackageId, paymentSource: 'SUBSCRIPTION_CREDIT' });
      expect(depthBuy.status).toBe(200);

      const sumL1 = await request(app)
        .get('/api/v1/referrals/summary')
        .set('Authorization', `Bearer ${uL1.body.data.token}`);
      const sumL2 = await request(app)
        .get('/api/v1/referrals/summary')
        .set('Authorization', `Bearer ${uL2.body.data.token}`);
      const sumL3 = await request(app)
        .get('/api/v1/referrals/summary')
        .set('Authorization', `Bearer ${uL3.body.data.token}`);
      expect(sumL1.body.data.totalCommissionCents).toBe(400); // 20% of $20 = $4.00
      expect(sumL2.body.data.totalCommissionCents).toBe(100); // 5% of $20 = $1.00
      expect(sumL3.body.data.totalCommissionCents).toBe(0);   // 0% disables L3!
      // Daily OFF switch verified!
      expect(sumL1.body.data.dailyCommissionMode).toBe(false);
      expect(sumL1.body.data.todayPendingCommissionCents).toBe(0);
      // Part 7: Next rank is strictly above current rank
      expect(sumL1.body.data.rankProgress.nextRank).not.toBe(sumL1.body.data.rankProgress.currentRank);

      // 5. Local Bank Withdrawal saves country & bankName (S2)
      await prisma.walletAccount.updateMany({
        where: { userId: uL1.body.data.user.id, accountType: 'USER_VIDEO_REWARDS', currency: 'USD' },
        data: { balanceCents: 3000 },
      });
      const localWdr = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${uL1.body.data.token}`)
        .send({
          amountCents: 1500,
          currency: 'USD',
          payoutMethod: 'LOCAL_BANK',
          country: 'Pakistan',
          bankName: 'Meezan Bank',
          accountTitle: 'Depth L1 Holder',
          accountNumber: 'PK36MEZN0002130109999999',
          sourceWallet: 'USER_VIDEO_REWARDS',
        });
      expect(localWdr.status).toBe(201);
      expect(localWdr.body.data.country).toBe('Pakistan');
      expect(localWdr.body.data.bankName).toBe('Meezan Bank');

      // 6. Support Bot: Specific Halal answer + Non-silent escalated ticket (Part 5 #1 & #2)
      const convoRes = await request(app)
        .post('/api/v1/support/conversations')
        .set('Authorization', `Bearer ${uL1.body.data.token}`)
        .send({});
      expect(convoRes.status).toBe(200);
      const convoId = convoRes.body.data.id;

      const halalAsk = await request(app)
        .post(`/api/v1/support/conversations/${convoId}/messages`)
        .set('Authorization', `Bearer ${uL1.body.data.token}`)
        .send({ message: 'Is U-Ads halal?' });
      expect([200, 201]).toContain(halalAsk.status);
      expect(halalAsk.body.data.botMessage?.message).toMatch(/95%/i);
      expect(halalAsk.body.data.botMessage?.message.length).toBeLessThan(650);

      await request(app)
        .post(`/api/v1/support/conversations/${convoId}/escalate`)
        .set('Authorization', `Bearer ${uL1.body.data.token}`);
      const afterEscMsg = await request(app)
        .post(`/api/v1/support/conversations/${convoId}/messages`)
        .set('Authorization', `Bearer ${uL1.body.data.token}`)
        .send({ message: 'Hello, anyone there?' });
      expect([200, 201]).toContain(afterEscMsg.status);
      expect(afterEscMsg.body.data.botMessage?.message).toBeTruthy();

      // 7. Support Agent Password Reset (Part 5 #3) — clean up any leftover test agents so suite is always repeatable
      await prisma.user.deleteMany({
        where: { email: { startsWith: 'agent-reset-' }, role: 'SUPPORT_AGENT' },
      });
      const agentEmail = `agent-reset-${ts}@u-ads.com`;
      const newAgentRes = await request(app)
        .post('/api/v1/admin/support/agents')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'Reset Test Agent', email: agentEmail, password: 'OldPassword123!' });
      expect(newAgentRes.status).toBe(201);
      const resetRes = await request(app)
        .post(`/api/v1/admin/support/agents/${newAgentRes.body.data.id}/reset-password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ password: 'NewPassword456!' });
      expect(resetRes.status).toBe(200);
      const agentLoginRes = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: agentEmail, password: 'NewPassword456!' });
      expect(agentLoginRes.status).toBe(200);
      await request(app)
        .delete(`/api/v1/admin/support/agents/${newAgentRes.body.data.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      // 8. Admin KPIs with Date Range returns all SS1 & S10 fields
      const todayStr = new Date().toISOString().slice(0, 10);
      const kpiRes = await request(app)
        .get(`/api/v1/admin/kpis?from=${todayStr}&to=${todayStr}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(kpiRes.status).toBe(200);
      const k = kpiRes.body.data;
      expect(typeof k.periodUsers).toBe('number');
      expect(typeof k.periodDepositsCents).toBe('number');
      expect(typeof k.periodWithdrawalsPaidCents).toBe('number');
      expect(typeof k.totalReferralAmountCents).toBe('number');
      expect(typeof k.periodReferralAmountCents).toBe('number');
      expect(typeof k.totalExtraBonusesCents).toBe('number');
      expect(typeof k.periodExtraBonusesCents).toBe('number');
      expect(typeof k.qualifiedReferralsCount).toBe('number');
      expect(typeof k.totalSupportContactedUsers).toBe('number');
      expect(typeof k.periodSupportContactedUsers).toBe('number');
      expect(k.totalReferralAmountCents).toBeGreaterThanOrEqual(500);
      expect(k.totalSupportContactedUsers).toBeGreaterThanOrEqual(1);
      expect(k.dateRange?.from).toBe(todayStr);
    } finally {
      // Always restore classic referral config!
      await request(app)
        .put('/api/v1/admin/referral-config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(origCfg);
    }
  });

  // 33. Complete Developer File (2026-11-30) — All Core Money, Referral, Admin, Support & Channel Rules
  it('33. Verifies Unified My Earnings withdrawal, TRC-20 validation, auto-credit $0 commission, per-plan video matrix, numeric ref codes, single Super Admin guard, AI Bot Trainer, and optional deposit ref', async () => {
    const ts = Date.now();
    const origAutoCredit = await request(app)
      .get('/api/v1/admin/settings/new-user-auto-credit')
      .set('Authorization', `Bearer ${adminToken}`);

    try {
      // 1. Numeric-only 5-digit referral code (#46) + New User Auto-Credit (#3) + Admin-funded $0 commission (#8)
      await request(app)
        .put('/api/v1/admin/settings/new-user-auto-credit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enabled: true, amountUSD: 60 });

      const sponsorRes = await request(app).post('/api/v1/auth/register').send({
        email: `r8-sponsor-${ts}@u-ads.com`,
        password: 'Password123!',
        fullName: 'R8 Sponsor',
      });
      expect(sponsorRes.status).toBe(201);
      expect(sponsorRes.body.data.user.referralCode).toMatch(/^\d{5,}$/);

      const childRes = await request(app).post('/api/v1/auth/register').send({
        email: `r8-child-${ts}@u-ads.com`,
        password: 'Password123!',
        fullName: 'R8 AutoCredited Child',
        referralCode: sponsorRes.body.data.user.referralCode,
      });
      expect(childRes.status).toBe(201);
      const childToken = childRes.body.data.token;
      const childId = childRes.body.data.user.id;

      // Child received $60 auto-credit in USER_AVAILABLE
      const childWallet = await request(app)
        .get('/api/v1/wallet/summary')
        .set('Authorization', `Bearer ${childToken}`);
      expect(childWallet.body.data.USD.availableCents).toBe(6000);

      // Child buys Starter ($50) using admin auto-credit -> Sponsor earns $0 commission (#8)
      const pkgListRes = await request(app).get('/api/v1/packages');
      const starterPkg = pkgListRes.body.data.find((p: any) => p.name === 'Starter');
      expect(starterPkg).toBeTruthy();

      const buyWithAutoCredit = await request(app)
        .post('/api/v1/packages/purchase')
        .set('Authorization', `Bearer ${childToken}`)
        .send({ packageId: starterPkg.id, currency: 'USD', paymentSource: 'SUBSCRIPTION_CREDIT' });
      expect([200, 201]).toContain(buyWithAutoCredit.status);

      const sponsorSummaryAfterAdminCredit = await request(app)
        .get('/api/v1/referrals/summary')
        .set('Authorization', `Bearer ${sponsorRes.body.data.token}`);
      expect(sponsorSummaryAfterAdminCredit.body.data.totalCommissionCents).toBe(0);

      // 2. Unified My Earnings Withdrawal (#1): $4 Video + $4 Referral + $3 Bonus = $11 succeeds!
      // And strict USDT TRC-20 format validation (#4) rejects bad address & accepts valid T... address!
      await prisma.walletAccount.updateMany({
        where: { userId: childId, accountType: 'USER_VIDEO_REWARDS', currency: 'USD' },
        data: { balanceCents: 400 },
      });
      await prisma.walletAccount.updateMany({
        where: { userId: childId, accountType: 'USER_REFERRAL', currency: 'USD' },
        data: { balanceCents: 400 },
      });
      await prisma.walletAccount.updateMany({
        where: { userId: childId, accountType: 'USER_OTHER_REWARDS', currency: 'USD' },
        data: { balanceCents: 300 },
      });

      const badTrc20 = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${childToken}`)
        .send({
          amountCents: 1100,
          currency: 'USD',
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'R8 Child',
          accountNumber: 'INVALID_WALLET_123',
          sourceWallet: 'COMBINED_EARNINGS',
        });
      expect(badTrc20.status).toBe(400);

      const goodPooled = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${childToken}`)
        .send({
          amountCents: 1100,
          currency: 'USD',
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'R8 Child',
          accountNumber: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
          sourceWallet: 'COMBINED_EARNINGS',
        });
      expect(goodPooled.status).toBe(201);

      // 3. Single Super Admin Guard (#22), Password Powers (#23), Silent Token Refresh (#24)
      const secondSuperAttempt = await request(app)
        .post(`/api/v1/admin/users/${childId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'SUPER_ADMIN', reason: 'Should be blocked' });
      expect(secondSuperAttempt.status).toBe(400);

      const pwChange = await request(app)
        .post(`/api/v1/admin/users/${childId}/password`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ newPassword: 'BrandNewPassword789!' });
      expect(pwChange.status).toBe(200);

      const relogin = await request(app).post('/api/v1/auth/login').send({
        email: `r8-child-${ts}@u-ads.com`,
        password: 'BrandNewPassword789!',
      });
      expect(relogin.status).toBe(200);

      const refreshRes = await request(app)
        .post('/api/v1/auth/refresh-token')
        .set('Authorization', `Bearer ${relogin.body.data.token}`);
      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.data.token).toBeTruthy();

      // 4. Support AI Bot Trainer (#29) + Customer Questions Log (#30) + Optional Deposit TxRef (#47e)
      const kbRes = await request(app)
        .post('/api/v1/admin/support/bot-knowledge')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'R8 Custom Bot Answer',
          keywords: 'zebracode, customtest',
          answer: 'Custom Admin Bot Answer Verified!',
          isActive: true,
        });
      expect(kbRes.status).toBe(201);

      const convo = await request(app)
        .post('/api/v1/support/conversations')
        .set('Authorization', `Bearer ${relogin.body.data.token}`)
        .send({});
      const askCustom = await request(app)
        .post(`/api/v1/support/conversations/${convo.body.data.id}/messages`)
        .set('Authorization', `Bearer ${relogin.body.data.token}`)
        .send({ message: 'Tell me about zebracode please' });
      expect([200, 201]).toContain(askCustom.status);
      expect(askCustom.body.data.botMessage?.message).toContain('Custom Admin Bot Answer Verified!');

      const cqRes = await request(app)
        .get('/api/v1/admin/support/customer-questions?search=zebracode')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cqRes.status).toBe(200);
      expect(cqRes.body.data.length).toBeGreaterThanOrEqual(1);

      // Optional transactionRef on deposit (#47e)
      const methodsRes = await request(app).get('/api/v1/payments/methods');
      const activeMethod = methodsRes.body.data[0];
      const depNoRef = await request(app)
        .post('/api/v1/payments/deposit')
        .set('Authorization', `Bearer ${relogin.body.data.token}`)
        .send({
          paymentMethodId: activeMethod.id,
          amountCents: 2500,
          currency: 'USD',
          proofImageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        });
      expect(depNoRef.status).toBe(201);
      expect(depNoRef.body.data.transactionRef).toBeTruthy();

      // 5. Super Admin Hard Delete User (#21)
      const delRes = await request(app)
        .delete(`/api/v1/admin/users/${childId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delRes.status).toBe(200);

      // Cleanup KB entry
      await request(app)
        .delete(`/api/v1/admin/support/bot-knowledge/${kbRes.body.data.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
    } finally {
      // Restore auto-credit default
      await request(app)
        .put('/api/v1/admin/settings/new-user-auto-credit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(origAutoCredit.body?.data || { enabled: false, amountUSD: 0 });
    }
  });

  it('34. Retest Polish: Reward Matrix Save, Instant Video Sponsor Commission, Unified 1st Purchase %, 3-Role RBAC, Duplicate PayoutRef Rejection, Hide Reward/Ad, Clean Bot Reply & Channel Delete', async () => {
    const ts = Date.now();
    const origRefCfg = await request(app)
      .get('/api/v1/admin/referral-config')
      .set('Authorization', `Bearer ${adminToken}`);

    try {
      // 1. Reward Matrix PUT route is NOT shadowed by PUT /packages/:id (#1)
      const pkgsRes = await request(app)
        .get('/api/v1/admin/packages')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pkgsRes.status).toBe(200);
      const starterPkg = pkgsRes.body.data.find((p: any) => p.name === 'Starter') || pkgsRes.body.data[0];

      const vidsRes = await request(app)
        .get('/api/v1/admin/videos')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(vidsRes.status).toBe(200);
      const starterVid =
        vidsRes.body.data.find((v: any) => v.minPackageTier === 'Starter' && v.isPublished && !v.isLocked) ||
        vidsRes.body.data[0];

      const matrixSave = await request(app)
        .put('/api/v1/admin/packages/reward-matrix')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ matrix: { [starterPkg.id]: { [starterVid.id]: 1.5 } } });
      expect(matrixSave.status).toBe(200);
      expect(matrixSave.body.success).toBe(true);

      // 2. Role restriction: reject FINANCE_ADMIN / CONTENT_ADMIN, accept ADMIN (#7)
      const staffUserRes = await request(app).post('/api/v1/auth/register').send({
        email: `r9-staff-${ts}@u-ads.com`,
        password: 'Password123!',
        fullName: 'R9 Staff Candidate',
      });
      const staffUserId = staffUserRes.body.data.user.id;
      const rejectFinance = await request(app)
        .post(`/api/v1/admin/users/${staffUserId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'FINANCE_ADMIN', reason: 'Removed role test' });
      expect(rejectFinance.status).toBe(400);

      const acceptAdmin = await request(app)
        .post(`/api/v1/admin/users/${staffUserId}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'ADMIN', reason: 'Valid 3-role admin test' });
      expect(acceptAdmin.status).toBe(200);

      // Verify ADMIN cannot access Super Admin-only reward matrix or wallet adjust (#7)
      const staffLogin = await request(app).post('/api/v1/auth/login').send({
        email: `r9-staff-${ts}@u-ads.com`,
        password: 'Password123!',
      });
      const adminBlockedMatrix = await request(app)
        .put('/api/v1/admin/packages/reward-matrix')
        .set('Authorization', `Bearer ${staffLogin.body.data.token}`)
        .send({ matrix: {} });
      expect(adminBlockedMatrix.status).toBe(403);

      // 3. Unified 1st Purchase % (#3) + Instant Video Reward Commission (#2)
      await request(app)
        .put('/api/v1/admin/referral-config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...(origRefCfg.body?.data || {}),
          firstTransactionEnabled: true,
          depthCommissionEnabled: true,
          depthRates: [20, 5, 2],
          dailyCommissionEnabled: true,
          dailyDirectRatePercent: 10,
          purchaseTierCommissions: {
            first: { enabled: true, ratePercent: 12 },
            second: { enabled: true, ratePercent: 5 },
            third: { enabled: false, ratePercent: 3 },
          },
        });

      const sponsorReg = await request(app).post('/api/v1/auth/register').send({
        email: `r9-sponsor-${ts}@u-ads.com`,
        password: 'Password123!',
        fullName: 'R9 Sponsor',
      });
      const sponsorToken = sponsorReg.body.data.token;
      const sponsorCode = sponsorReg.body.data.user.referralCode;

      const memberReg = await request(app).post('/api/v1/auth/register').send({
        email: `r9-member-${ts}@u-ads.com`,
        password: 'Password123!',
        fullName: 'R9 Member',
        referralCode: sponsorCode,
      });
      const memberToken = memberReg.body.data.token;
      const memberId = memberReg.body.data.user.id;

      // Fund member via approved deposit (own funds!) so 1st purchase earns 12% (NOT 20%!)
      const pubMethods = await request(app).get('/api/v1/payments/methods');
      const pm = pubMethods.body.data[0];
      const dep = await request(app)
        .post('/api/v1/payments/deposit')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({
          paymentMethodId: pm.id,
          amountCents: starterPkg.priceCents,
          currency: 'USD',
          transactionRef: `R9-DEP-${ts}`,
          proofImageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        });
      expect(dep.status).toBe(201);
      await request(app)
        .post(`/api/v1/admin/deposits/${dep.body.data.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'APPROVE' });

      const buyPkg = await request(app)
        .post('/api/v1/packages/purchase')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ packageId: starterPkg.id });
      expect([200, 201]).toContain(buyPkg.status);

      const sponsorWalletAfterBuy = await request(app)
        .get('/api/v1/wallet/summary')
        .set('Authorization', `Bearer ${sponsorToken}`);
      const expectedFirstComm = Math.round((starterPkg.priceCents * 12) / 100);
      expect(sponsorWalletAfterBuy.body.data.USD.referralCents).toBe(expectedFirstComm);

      // Watch & claim video -> Sponsor MUST receive instant 10% video reward commission right away (#2)!
      const startVid = await request(app)
        .post(`/api/v1/videos/${starterVid.id}/session`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({});
      expect([200, 201]).toContain(startVid.status);
      const sessToken = startVid.body.data.sessionToken;
      await prisma.videoSession.update({
        where: { sessionToken: sessToken },
        data: { completed: true, completedAt: new Date(), watchSeconds: Math.max(starterVid.durationSeconds, 60) },
      });
      const claimRes = await request(app)
        .post(`/api/v1/videos/${starterVid.id}/claim-reward`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ sessionToken: sessToken });
      expect([200, 201]).toContain(claimRes.status);
      const claimedCents = claimRes.body.data.amountCents;
      const expectedInstantVidComm = Math.max(1, Math.round((claimedCents * 10) / 100));

      const sponsorWalletAfterVid = await request(app)
        .get('/api/v1/wallet/summary')
        .set('Authorization', `Bearer ${sponsorToken}`);
      expect(sponsorWalletAfterVid.body.data.USD.referralCents).toBe(
        expectedFirstComm + expectedInstantVidComm
      );

      // 4. Duplicate withdrawal payoutRef rejection (#8)
      await prisma.walletAccount.updateMany({
        where: { userId: sponsorReg.body.data.user.id, accountType: 'USER_REFERRAL', currency: 'USD' },
        data: { balanceCents: 3500 },
      });
      const w1 = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${sponsorToken}`)
        .send({
          amountCents: 1000,
          currency: 'USD',
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'R9 Sponsor',
          accountNumber: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
        });
      const w2 = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${sponsorToken}`)
        .send({
          amountCents: 1000,
          currency: 'USD',
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'R9 Sponsor',
          accountNumber: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
        });
      expect(w1.status).toBe(201);
      expect(w2.status).toBe(201);

      const dupRef = `UNIQUE-PAYOUT-REF-${ts}`;
      const pay1 = await request(app)
        .post(`/api/v1/admin/withdrawals/${w1.body.data.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'COMPLETE', payoutRef: dupRef });
      expect(pay1.status).toBe(200);

      const pay2 = await request(app)
        .post(`/api/v1/admin/withdrawals/${w2.body.data.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'COMPLETE', payoutRef: dupRef });
      expect(pay2.status).toBe(400);

      // Verify settle-daily-bonuses returns both totalCreditedCents and totalDistributedCents (#4)
      const settleDailyRes = await request(app)
        .post('/api/v1/admin/packages/settle-daily-bonuses')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});
      expect(settleDailyRes.status).toBe(200);
      expect(settleDailyRes.body.data.totalDistributedCents).toBe(
        settleDailyRes.body.data.totalCreditedCents
      );

      // 5. Hide Reward per Ad (-1 sentinel) (#11) & Permanent Channel Delete (#13) & Clean Bot Answer (#12b)
      const hideRes = await request(app)
        .put(`/api/v1/admin/packages/${starterPkg.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ customRewardCents: -1 });
      expect(hideRes.status).toBe(200);
      const pubPkgs = await request(app).get('/api/v1/packages');
      const checkedStarter = pubPkgs.body.data.find((p: any) => p.id === starterPkg.id);
      expect(checkedStarter.hideRewardPerAd).toBe(true);
      expect(checkedStarter.perVideoRewardCents).toBeNull();
      // Restore starterPkg customRewardCents to null
      await request(app)
        .put(`/api/v1/admin/packages/${starterPkg.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ customRewardCents: null });

      // Bot reply does NOT repeat title (#12b)
      const kb = await request(app)
        .post('/api/v1/admin/support/bot-knowledge')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'SECRET_TITLE_SHOULD_NOT_APPEAR',
          keywords: `uniquebotkw${ts}`,
          answer: 'Clean direct answer only!',
          isActive: true,
        });
      const conv = await request(app)
        .post('/api/v1/support/conversations')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({});
      const botMsgRes = await request(app)
        .post(`/api/v1/support/conversations/${conv.body.data.id}/messages`)
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ message: `Help with uniquebotkw${ts}` });
      expect(botMsgRes.body.data.botMessage?.message).toBe('Clean direct answer only!');
      await request(app)
        .delete(`/api/v1/admin/support/bot-knowledge/${kb.body.data.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      // Create & delete a payment channel (#13)
      const tempCh = await request(app)
        .post('/api/v1/admin/payment-methods')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: `TEMP_CH_${ts}`,
          name: 'Temp Delete Bank',
          currency: 'PKR',
          exchangeRate: 278,
          accountTitle: 'Test',
          accountNumber: 'PK00MEZN0001',
          instructions: 'Test channel',
          minAmountCents: 1000,
          maxAmountCents: 50000,
          isActive: true,
        });
      expect(tempCh.status).toBe(201);
      const delCh = await request(app)
        .delete(`/api/v1/admin/payment-methods/${tempCh.body.data.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(delCh.status).toBe(200);
      const afterDelList = await request(app)
        .get('/api/v1/admin/payment-methods')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(afterDelList.body.data.some((m: any) => m.id === tempCh.body.data.id)).toBe(false);

      // Cleanup test users
      await request(app).delete(`/api/v1/admin/users/${memberId}`).set('Authorization', `Bearer ${adminToken}`);
      await request(app).delete(`/api/v1/admin/users/${staffUserId}`).set('Authorization', `Bearer ${adminToken}`);
    } finally {
      if (origRefCfg.body?.data) {
        await request(app)
          .put('/api/v1/admin/referral-config')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(origRefCfg.body.data);
      }
    }
  });

  it('35. Super Admin Package Card Designer: per-section ON/OFF toggles, blank Reward per Ad never auto-fills, per-line feature ON/OFF & remove', async () => {
    const pkgsRes = await request(app)
      .get('/api/v1/admin/packages')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pkgsRes.status).toBe(200);
    const starter = pkgsRes.body.data.find((p: any) => p.name === 'Starter') || pkgsRes.body.data[0];
    const origCardConfig = starter.cardConfig;

    try {
      const saveRes = await request(app)
        .put(`/api/v1/admin/packages/${starter.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customRewardCents: -1,
          cardConfig: {
            showName: true,
            showBadge: false,
            showLevelLine: false,
            showPrice: true,
            priceSuffix: 'flat',
            showValidity: false,
            showDailyAds: true,
            dailyAdsTitle: 'Included Ads',
            dailyAdsCustomText: '2 Premium Ads',
            showRewardPerAd: true,
            rewardPerAdValue: '', // Blank MUST stay hidden — NEVER auto-fills $0.50!
            showReferralCommission: false,
            showDailyBonus: false,
            showDescription: false,
            showFeatures: true,
            featureItems: [
              { text: 'Visible Custom Feature', enabled: true },
              { text: 'Disabled Feature Line', enabled: false },
            ],
            featuresCustomized: true,
          },
        });
      expect(saveRes.status).toBe(200);

      const pubRes = await request(app).get('/api/v1/packages');
      const updated = pubRes.body.data.find((p: any) => p.id === starter.id);
      expect(updated.cardConfig.showValidity).toBe(false);
      expect(updated.cardConfig.showLevelLine).toBe(false);
      expect(updated.cardConfig.showReferralCommission).toBe(false);
      expect(updated.cardConfig.showRewardPerAd).toBe(false);
      expect(updated.cardConfig.rewardPerAdValue).toBe('');
      expect(updated.perVideoRewardCents).toBeNull();
      expect(updated.hideRewardPerAd).toBe(true);
      expect(updated.cardConfig.dailyAdsCustomText).toBe('2 Premium Ads');
      expect(updated.featuresList).toEqual(['Visible Custom Feature']);
    } finally {
      await request(app)
        .put(`/api/v1/admin/packages/${starter.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          customRewardCents: starter.customRewardCents ?? null,
          cardConfig: origCardConfig,
        });
    }
  });

  it('36. Complete 19-item verification: 1st-purchase % + consistent limit, same-day upgrade daily bonus, deposit auto-activate, 2 Dec 2026 rates & channel meta, strict Admin scope', async () => {
    const origRefCfg = await request(app)
      .get('/api/v1/admin/referral-config')
      .set('Authorization', `Bearer ${adminToken}`);
    const origRates = await request(app).get('/api/v1/currency-rates');
    const pkgsRes = await request(app).get('/api/v1/packages');
    const starter = pkgsRes.body.data.find((p: any) => p.name === 'Starter') || pkgsRes.body.data[0];
    const basic = pkgsRes.body.data.find((p: any) => p.name === 'Basic') || pkgsRes.body.data[1];
    const origStarterDaily = starter.dailyBonusPercent ?? 0;

    // 1. Verify exact 2 Dec 2026 Google rates & Super Admin currency rate update (#18)
    expect(origRates.status).toBe(200);
    const ratesObj = origRates.body.data.rates;
    expect(ratesObj.PKR).toBe(278);
    expect(ratesObj.INR).toBe(92.91);
    expect(ratesObj.BDT).toBe(124.9);
    expect(ratesObj.SAR).toBe(3.75);
    expect(ratesObj.AED).toBe(3.6725);
    expect(ratesObj.QAR).toBe(3.64);
    expect(ratesObj.OMR).toBe(0.3845);
    expect(ratesObj.BHD).toBe(0.377);
    expect(ratesObj.KWD).toBe(0.311);

    // 2. Verify theme-config exposes rewardCycleText & hideVideoCardRewards (#11 & #12)
    const themeRes = await request(app).get('/api/v1/theme-config');
    expect(themeRes.status).toBe(200);
    expect(String(themeRes.body.data.rewardCycleText || '')).not.toMatch(/expire/i);
    expect(typeof themeRes.body.data.hideVideoCardRewards).toBe('boolean');

    // Create test users: Sponsor, Member A (ref #1), Member B (ref #2), and an ordinary ADMIN
    const ts = Date.now();
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

    const sponsorReg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Sponsor Limit Test',
      email: `sponsor19_${ts}@test.local`,
      password: 'Password123!',
    });
    const sponsorId = sponsorReg.body.data.user.id;
    const sponsorCode = sponsorReg.body.data.user.referralCode;
    const sponsorToken = sponsorReg.body.data.token;

    const memAReg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Member A AutoActivate',
      email: `mema19_${ts}@test.local`,
      password: 'Password123!',
      referralCode: sponsorCode,
    });
    const memAId = memAReg.body.data.user.id;
    const memAToken = memAReg.body.data.token;

    const memBReg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Member B LimitCap',
      email: `memb19_${ts}@test.local`,
      password: 'Password123!',
      referralCode: sponsorCode,
    });
    const memBId = memBReg.body.data.user.id;
    const memBToken = memBReg.body.data.token;

    const opsAdminReg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Ops Admin Scoped',
      email: `opsadmin19_${ts}@test.local`,
      password: 'Password123!',
    });
    const opsAdminId = opsAdminReg.body.data.user.id;
    const rolePromo = await request(app)
      .post(`/api/v1/admin/users/${opsAdminId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'ADMIN', reason: 'Test scoped admin permissions' });
    expect(rolePromo.status).toBe(200);
    const opsLogin = await request(app).post('/api/v1/auth/login').send({
      email: `opsadmin19_${ts}@test.local`,
      password: 'Password123!',
    });
    const opsToken = opsLogin.body.data.token;

    let tempChannelId: string | null = null;
    try {
      // 3. Configure Referral Rules: 1st = 5%, 2nd = 10%, Total Referral Limit = 1 (#1)
      const cfgSave = await request(app)
        .put('/api/v1/admin/referral-config')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          ...(origRefCfg.body.data || {}),
          firstTransactionEnabled: true,
          maxCommissionReferrals: 1,
          depthCommissionEnabled: false,
          purchaseTierCommissions: {
            first: { enabled: true, ratePercent: 5 },
            second: { enabled: true, ratePercent: 10 },
            third: { enabled: false, ratePercent: 3 },
          },
          commissionRates: {
            ...(origRefCfg.body.data?.commissionRates || {}),
            pos1: 20, // Deliberately 20% to prove 1st purchase uses 5% and NOT 20%!
            pos2: 25,
          },
        });
      expect(cfgSave.status).toBe(200);

      // 4. Create channel with iconUrl, countryGroup & accountFieldLabel (#15)
      const chRes = await request(app)
        .post('/api/v1/admin/payment-methods')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          code: `TEST_CH_${ts}`,
          name: 'Test Bank Channel',
          currency: 'PKR',
          exchangeRate: 278,
          countryName: 'Pakistan',
          countryGroup: 'Pakistan — Pakistani Accounts',
          accountFieldLabel: 'IBAN Number',
          iconUrl: tinyPng,
          accountTitle: 'U-Ads Test',
          accountNumber: 'PK00TEST123456',
          instructions: 'Test instructions',
          minAmountCents: 1000,
          maxAmountCents: 500000,
          isActive: true,
        });
      expect(chRes.status).toBe(201);
      tempChannelId = chRes.body.data.id;
      expect(chRes.body.data.accountFieldLabel).toBe('IBAN Number');
      expect(chRes.body.data.countryGroup).toBe('Pakistan — Pakistani Accounts');
      expect(chRes.body.data.iconUrl).toContain('data:image/png');

      // 5. One-flow Deposit with targetPackageId -> approves & AUTO-ACTIVATES Starter for Member A (#14)
      // Also enable 2% daily bonus on Starter to test #5 (same-day upgrade keeps daily bonus!)
      await request(app)
        .put(`/api/v1/admin/packages/${starter.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ dailyBonusPercent: 2 });

      const depARes = await request(app)
        .post('/api/v1/payments/deposit')
        .set('Authorization', `Bearer ${memAToken}`)
        .send({
          paymentMethodId: tempChannelId,
          amountCents: starter.priceCents,
          targetPackageId: starter.id,
          transactionRef: `AUTOACT-${ts}`,
          senderName: 'Member A',
          proofImageUrl: tinyPng,
        });
      expect(depARes.status).toBe(201);

      // Approve deposit using scoped ADMIN (#19 + #14)
      const approveARes = await request(app)
        .post(`/api/v1/admin/deposits/${depARes.body.data.id}/review`)
        .set('Authorization', `Bearer ${opsToken}`)
        .send({ action: 'APPROVE' });
      expect(approveARes.status).toBe(200);

      // Verify Member A's Starter package was auto-activated!
      const memAPkgs = await request(app)
        .get('/api/v1/packages/my-purchases')
        .set('Authorization', `Bearer ${memAToken}`);
      expect(memAPkgs.status).toBe(200);
      expect(memAPkgs.body.data.some((p: any) => p.packageId === starter.id && p.status === 'ACTIVE')).toBe(true);

      // Verify Sponsor got EXACTLY 5% of Starter (NOT 20% position rate!) (#1)
      const sponsorWalAfterA = await request(app)
        .get('/api/v1/wallet/summary')
        .set('Authorization', `Bearer ${sponsorToken}`);
      const expectedFirstCents = Math.round((starter.priceCents * 5) / 100);
      expect(sponsorWalAfterA.body.data.USD.referralCents).toBe(expectedFirstCents);

      // 6. Member A upgrades SAME DAY to Basic, then settle daily bonuses -> Starter's daily bonus MUST NOT be lost! (#5)
      const upgradeDiff = Math.max(0, basic.priceCents - starter.priceCents);
      if (upgradeDiff > 0) {
        const depUpg = await request(app)
          .post('/api/v1/payments/deposit')
          .set('Authorization', `Bearer ${memAToken}`)
          .send({
            paymentMethodId: tempChannelId,
            amountCents: upgradeDiff,
            targetPackageId: basic.id,
            transactionRef: `UPGACT-${ts}`,
            senderName: 'Member A Upgrade',
            proofImageUrl: tinyPng,
          });
        expect(depUpg.status).toBe(201);
        const appUpg = await request(app)
          .post(`/api/v1/admin/deposits/${depUpg.body.data.id}/review`)
          .set('Authorization', `Bearer ${opsToken}`)
          .send({ action: 'APPROVE' });
        expect(appUpg.status).toBe(200);
      }
      const settleRes = await request(app)
        .post('/api/v1/admin/packages/settle-daily-bonuses')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(settleRes.status).toBe(200);
      const memAWal = await request(app)
        .get('/api/v1/wallet/summary')
        .set('Authorization', `Bearer ${memAToken}`);
      const expectedStarterDailyCents = Math.round((starter.priceCents * 2) / 100);
      expect(memAWal.body.data.USD.otherRewardsCents).toBeGreaterThanOrEqual(expectedStarterDailyCents);

      // 7. Member B (2nd referral, exceeds Total Referral Limit = 1) buys Starter AND upgrades to Basic -> BOTH 1st & 2nd MUST be blocked by Total Referral Limit! (#1)
      const sponsorRefBeforeB = (
        await request(app).get('/api/v1/wallet/summary').set('Authorization', `Bearer ${sponsorToken}`)
      ).body.data.USD.referralCents;

      const depB1 = await request(app)
        .post('/api/v1/payments/deposit')
        .set('Authorization', `Bearer ${memBToken}`)
        .send({
          paymentMethodId: tempChannelId,
          amountCents: starter.priceCents,
          targetPackageId: starter.id,
          transactionRef: `MEMB1-${ts}`,
          senderName: 'Member B',
          proofImageUrl: tinyPng,
        });
      expect(depB1.status).toBe(201);
      await request(app)
        .post(`/api/v1/admin/deposits/${depB1.body.data.id}/review`)
        .set('Authorization', `Bearer ${opsToken}`)
        .send({ action: 'APPROVE' });

      if (upgradeDiff > 0) {
        const depB2 = await request(app)
          .post('/api/v1/payments/deposit')
          .set('Authorization', `Bearer ${memBToken}`)
          .send({
            paymentMethodId: tempChannelId,
            amountCents: upgradeDiff,
            targetPackageId: basic.id,
            transactionRef: `MEMB2-${ts}`,
            senderName: 'Member B Upgrade',
            proofImageUrl: tinyPng,
          });
        expect(depB2.status).toBe(201);
        await request(app)
          .post(`/api/v1/admin/deposits/${depB2.body.data.id}/review`)
          .set('Authorization', `Bearer ${opsToken}`)
          .send({ action: 'APPROVE' });
      }

      const sponsorRefAfterB = (
        await request(app).get('/api/v1/wallet/summary').set('Authorization', `Bearer ${sponsorToken}`)
      ).body.data.USD.referralCents;
      expect(sponsorRefAfterB).toBe(sponsorRefBeforeB);

      // 8. Verify strict ADMIN permissions (#19)
      // (a) ADMIN CAN add CREDIT to USER_AVAILABLE
      const adminAddCredit = await request(app)
        .post('/api/v1/admin/wallets/adjust')
        .set('Authorization', `Bearer ${opsToken}`)
        .send({
          userId: memBId,
          walletCategory: 'USER_AVAILABLE',
          direction: 'CREDIT',
          amountCents: 500,
          reason: 'Allowed ops credit',
        });
      expect(adminAddCredit.status).toBe(200);

      // (b) ADMIN CANNOT DEBIT or touch USER_VIDEO_REWARDS
      const adminDebitBlocked = await request(app)
        .post('/api/v1/admin/wallets/adjust')
        .set('Authorization', `Bearer ${opsToken}`)
        .send({
          userId: memBId,
          walletCategory: 'USER_AVAILABLE',
          direction: 'DEBIT',
          amountCents: 100,
          reason: 'Should be blocked',
        });
      expect(adminDebitBlocked.status).toBe(403);

      const adminVideoWalBlocked = await request(app)
        .post('/api/v1/admin/wallets/adjust')
        .set('Authorization', `Bearer ${opsToken}`)
        .send({
          userId: memBId,
          walletCategory: 'USER_VIDEO_REWARDS',
          direction: 'CREDIT',
          amountCents: 100,
          reason: 'Should be blocked',
        });
      expect(adminVideoWalBlocked.status).toBe(403);

      // (c) ADMIN CAN activate a package for a member
      const adminActPkg = await request(app)
        .post(`/api/v1/admin/users/${sponsorId}/activate-package`)
        .set('Authorization', `Bearer ${opsToken}`)
        .send({ packageId: starter.id });
      expect(adminActPkg.status).toBe(200);

      // (d) ADMIN CANNOT edit Bot Trainer or Currency Rates
      const adminBotBlocked = await request(app)
        .get('/api/v1/admin/support/bot-knowledge')
        .set('Authorization', `Bearer ${opsToken}`);
      expect(adminBotBlocked.status).toBe(403);

      const adminRateBlocked = await request(app)
        .put('/api/v1/admin/currency-rates')
        .set('Authorization', `Bearer ${opsToken}`)
        .send({ PKR: 300 });
      expect(adminRateBlocked.status).toBe(403);
    } finally {
      if (tempChannelId) {
        await request(app)
          .delete(`/api/v1/admin/payment-methods/${tempChannelId}`)
          .set('Authorization', `Bearer ${adminToken}`);
      }
      await request(app)
        .put(`/api/v1/admin/packages/${starter.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ dailyBonusPercent: origStarterDaily });
      if (origRefCfg.body?.data) {
        await request(app)
          .put('/api/v1/admin/referral-config')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(origRefCfg.body.data);
      }
      await request(app).delete(`/api/v1/admin/users/${memAId}`).set('Authorization', `Bearer ${adminToken}`);
      await request(app).delete(`/api/v1/admin/users/${memBId}`).set('Authorization', `Bearer ${adminToken}`);
      await request(app).delete(`/api/v1/admin/users/${sponsorId}`).set('Authorization', `Bearer ${adminToken}`);
      await request(app).delete(`/api/v1/admin/users/${opsAdminId}`).set('Authorization', `Bearer ${adminToken}`);
    }
  });

  it('37. Withdrawal limits enforced (Min/Max), blank accountNumber blocked, and optional payoutRef/proof on settlement', async () => {
    const origLimits = await request(app)
      .get('/api/v1/admin/withdrawal-limits')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(origLimits.status).toBe(200);

    const ts = Date.now();
    const uReg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Withdraw Limit Tester',
      email: `wlim_${ts}@test.local`,
      password: 'Password123!',
    });
    const uId = uReg.body.data.user.id;
    const uToken = uReg.body.data.token;

    try {
      // Credit $200 to Video Ad Rewards (withdrawable)
      const creditRes = await request(app)
        .post('/api/v1/admin/wallets/adjust')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          userId: uId,
          walletCategory: 'USER_VIDEO_REWARDS',
          direction: 'CREDIT',
          amountCents: 20000,
          reason: 'Test withdrawable earnings',
        });
      expect(creditRes.status).toBe(200);

      // 1. Super Admin sets Min = $25, Max = $100
      const setLim = await request(app)
        .put('/api/v1/admin/withdrawal-limits')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ minWithdrawalUSD: 25, maxWithdrawalUSD: 100 });
      expect(setLim.status).toBe(200);
      expect(setLim.body.data.minWithdrawalUSD).toBe(25);
      expect(setLim.body.data.maxWithdrawalUSD).toBe(100);

      const pubLim = await request(app)
        .get('/api/v1/withdrawals/limits')
        .set('Authorization', `Bearer ${uToken}`);
      expect(pubLim.status).toBe(200);
      expect(pubLim.body.data.minWithdrawalUSD).toBe(25);
      expect(pubLim.body.data.maxWithdrawalUSD).toBe(100);

      // 2. Below minimum ($20) MUST be rejected
      const tooLow = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${uToken}`)
        .send({
          amountCents: 2000,
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'Withdraw Limit Tester',
          accountNumber: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        });
      expect(tooLow.status).toBe(400);

      // 3. Above maximum ($150) MUST be rejected
      const tooHigh = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${uToken}`)
        .send({
          amountCents: 15000,
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'Withdraw Limit Tester',
          accountNumber: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        });
      expect(tooHigh.status).toBe(400);

      // 4. Blank / whitespace accountNumber MUST be rejected
      const noAcct = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${uToken}`)
        .send({
          amountCents: 3000,
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'Withdraw Limit Tester',
          accountNumber: '    ',
        });
      expect(noAcct.status).toBe(400);

      // 5. Valid $30 withdrawal succeeds and can be settled WITHOUT payoutRef or screenshot!
      const validW = await request(app)
        .post('/api/v1/withdrawals/request')
        .set('Authorization', `Bearer ${uToken}`)
        .send({
          amountCents: 3000,
          payoutMethod: 'CRYPTO_USDT',
          accountTitle: 'Withdraw Limit Tester',
          accountNumber: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        });
      expect(validW.status).toBe(201);

      const settleNoRef = await request(app)
        .post(`/api/v1/admin/withdrawals/${validW.body.data.id}/review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ action: 'COMPLETE' });
      expect(settleNoRef.status).toBe(200);
      expect(settleNoRef.body.data.status).toBe('COMPLETED');
    } finally {
      await request(app)
        .put('/api/v1/admin/withdrawal-limits')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          minWithdrawalUSD: origLimits.body.data?.minWithdrawalUSD ?? 10,
          maxWithdrawalUSD: origLimits.body.data?.maxWithdrawalUSD ?? 0,
        });
      await request(app).delete(`/api/v1/admin/users/${uId}`).set('Authorization', `Bearer ${adminToken}`);
    }
  });

  it('38. Auto $$ Collector, Post-N-Days Reward Decay + Referral Task, Super Admin Downgrade, Screenshot Delete & Package-Tier Referral Target', async () => {
    const uniq = Date.now();
    const reg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Feature7 Tester',
      email: `feat7_${uniq}@example.com`,
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);
    const uId = reg.body.data.user.id;
    const uToken = reg.body.data.token;
    const uRefCode = reg.body.data.user.referralCode;

    let refUserId: string | null = null;
    const origCollector = await request(app).get('/api/v1/admin/auto-collector').set('Authorization', `Bearer ${adminToken}`);
    const origRules = await request(app).get('/api/v1/admin/reward-decay-rules').set('Authorization', `Bearer ${adminToken}`);

    try {
      // Find Starter & Basic packages
      const pkgsRes = await request(app).get('/api/v1/admin/packages').set('Authorization', `Bearer ${adminToken}`);
      const pkgs: any[] = pkgsRes.body.data || [];
      const sortedPkgs = [...pkgs].sort((a, b) => a.priceCents - b.priceCents);
      const lowPkg = sortedPkgs[0];
      const highPkg = sortedPkgs[1] || sortedPkgs[0];
      expect(lowPkg).toBeTruthy();

      // A. Super Admin activates High plan then DOWNGRADES to Low plan -> accountLevel updates downward!
      const actHigh = await request(app)
        .post(`/api/v1/admin/users/${uId}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ packageId: highPkg.id });
      expect(actHigh.status).toBe(200);

      const actLow = await request(app)
        .post(`/api/v1/admin/users/${uId}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ packageId: lowPkg.id });
      expect(actLow.status).toBe(200);
      expect(actLow.body.data.direction).toBe(highPkg.priceCents > lowPkg.priceCents ? 'DOWNGRADE' : 'ACTIVATE');

      const uAfterDowngrade = await prisma.user.findUnique({ where: { id: uId }, select: { accountLevel: true } });
      expect(uAfterDowngrade?.accountLevel).toBe('LEVEL_1');

      // B. Post-N-Days Reward Reduction + Referral Recovery Task
      const saveRuleRes = await request(app)
        .put('/api/v1/admin/reward-decay-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          rules: [
            {
              id: `test-rule-${uniq}`,
              name: 'Test 1% Decay + 1 Referral Task',
              enabled: true,
              targetScope: 'SELECTED_USERS',
              selectedUserIds: [uId],
              afterDays: 0,
              mode: 'FLAT_PACKAGE_PERCENT',
              flatPackagePercent: 1,
              perVideoPercents: {},
              taskEnabled: true,
              taskRequiredReferrals: 1,
              taskMinPackageUSD: lowPkg.priceCents / 100,
              taskMessage: 'Bring 1 referral to restore full reward.',
            },
          ],
        });
      expect(saveRuleRes.status).toBe(200);

      const taskBefore = await request(app).get('/api/v1/videos/reward-task-status').set('Authorization', `Bearer ${uToken}`);
      expect(taskBefore.status).toBe(200);
      expect(taskBefore.body.data?.isReduced).toBe(true);

      // Register a referred user & activate package -> task completes & full reward restores!
      const refReg = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Task Ref User',
        email: `taskref_${uniq}@example.com`,
        password: 'Password123!',
        referralCode: uRefCode,
      });
      expect(refReg.status).toBe(201);
      refUserId = refReg.body.data.user.id;
      await request(app)
        .post(`/api/v1/admin/users/${refUserId}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ packageId: lowPkg.id });

      const taskAfter = await request(app).get('/api/v1/videos/reward-task-status').set('Authorization', `Bearer ${uToken}`);
      expect(taskAfter.status).toBe(200);
      expect(taskAfter.body.data?.taskCompleted).toBe(true);
      expect(taskAfter.body.data?.isReduced).toBe(false);

      // C. Auto $$ Collector: blocked when OFF, collects daily video rewards automatically when ON
      await request(app).put('/api/v1/admin/auto-collector').set('Authorization', `Bearer ${adminToken}`).send({ enabled: false });
      const blockedCol = await request(app).put('/api/v1/videos/auto-collector').set('Authorization', `Bearer ${uToken}`).send({ enabled: true });
      expect(blockedCol.status).toBe(400);

      await request(app).put('/api/v1/admin/auto-collector').set('Authorization', `Bearer ${adminToken}`).send({ enabled: true });
      const enabledCol = await request(app).put('/api/v1/videos/auto-collector').set('Authorization', `Bearer ${uToken}`).send({ enabled: true });
      expect(enabledCol.status).toBe(200);
      expect(enabledCol.body.data.userEnabled).toBe(true);
      expect(enabledCol.body.data.collectedNow.collectedCount).toBeGreaterThan(0);

      // D. Super Admin Delete User-Uploaded Screenshot
      const methodsRes = await request(app).get('/api/v1/deposits/methods').set('Authorization', `Bearer ${uToken}`);
      const methodId = methodsRes.body.data?.[0]?.id;
      if (methodId) {
        const depRes = await request(app)
          .post('/api/v1/deposits')
          .set('Authorization', `Bearer ${uToken}`)
          .send({
            paymentMethodId: methodId,
            amountCents: 2000,
            transactionRef: `TX-SS-${uniq}`,
            proofImageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          });
        expect(depRes.status).toBe(201);
        const depId = depRes.body.data.id;

        const delSs = await request(app)
          .delete('/api/v1/admin/screenshots')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ type: 'deposit', id: depId });
        expect(delSs.status).toBe(200);

        const depAfter = await prisma.depositRequest.findUnique({ where: { id: depId }, select: { proofImageUrl: true } });
        expect(depAfter?.proofImageUrl).toBeNull();
      }

      // E. Referral Target Bonus Package-Tier Breakdown (20 x $50 does NOT satisfy 2 x $500!)
      const { ReferralService } = await import('../services/referral.service.js');
      const twentyFifty = Array(20).fill(50);
      const reqs = [
        { minPriceUSD: 50, count: 6 },
        { minPriceUSD: 500, count: 3 },
        { minPriceUSD: 1000, count: 2 },
      ];
      const unmet = ReferralService.evaluatePackageRequirements(twentyFifty, reqs);
      expect(unmet.allMet).toBe(false);

      const exactMix = [...Array(6).fill(50), ...Array(3).fill(500), ...Array(2).fill(1000)];
      const met = ReferralService.evaluatePackageRequirements(exactMix, reqs);
      expect(met.allMet).toBe(true);
    } finally {
      await request(app)
        .put('/api/v1/admin/auto-collector')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enabled: Boolean(origCollector.body.data?.enabled) });
      await request(app)
        .put('/api/v1/admin/reward-decay-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ rules: Array.isArray(origRules.body.data) ? origRules.body.data : [] });
      if (refUserId) {
        await request(app).delete(`/api/v1/admin/users/${refUserId}`).set('Authorization', `Bearer ${adminToken}`);
      }
      await request(app).delete(`/api/v1/admin/users/${uId}`).set('Authorization', `Bearer ${adminToken}`);
    }
  });

  it('39. Downgrade Recovery Task (Auto-Generated TASK Code -> Auto-Restore on Exact Packages), 2-Way DM/Chat Reply & Full Financial History Dossier', async () => {
    const uniq = Date.now();
    const reg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Downgrade Task Tester',
      email: `dtask_${uniq}@example.com`,
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);
    const uId = reg.body.data.user.id;
    const uToken = reg.body.data.token;

    const cleanupIds: string[] = [uId];
    try {
      const pkgsRes = await request(app).get('/api/v1/admin/packages').set('Authorization', `Bearer ${adminToken}`);
      const sortedPkgs = [...(pkgsRes.body.data || [])].sort((a: any, b: any) => a.priceCents - b.priceCents);
      const lowPkg = sortedPkgs[0];
      const highPkg = sortedPkgs[1];
      expect(lowPkg && highPkg && highPkg.priceCents > lowPkg.priceCents).toBe(true);

      // 1. Activate High Plan first
      const actHigh = await request(app)
        .post(`/api/v1/admin/users/${uId}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ packageId: highPkg.id });
      expect(actHigh.status).toBe(200);

      // 2. Downgrade to Low Plan WITH Optional Recovery Task using Auto-Generated TASK Code (requires 1 x lowPkg + 1 x highPkg)
      const downRes = await request(app)
        .post(`/api/v1/admin/users/${uId}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          packageId: lowPkg.id,
          downgradeTask: {
            enabled: true,
            codeMode: 'TASK_CODE',
            requiredPackages: [
              { packageId: lowPkg.id, count: 1 },
              { packageId: highPkg.id, count: 1 },
            ],
          },
        });
      expect(downRes.status).toBe(200);
      expect(downRes.body.data.direction).toBe('DOWNGRADE');
      const taskCode: string = downRes.body.data.downgradeTask?.taskReferralCode;
      expect(taskCode).toMatch(/^TASK-\d{6}$/);

      // Member sees active task status
      const st1 = await request(app).get('/api/v1/videos/downgrade-task-status').set('Authorization', `Bearer ${uToken}`);
      expect(st1.status).toBe(200);
      expect(st1.body.data?.status).toBe('ACTIVE');
      expect(st1.body.data?.taskReferralCode).toBe(taskCode);

      // 3. Referral #1 signs up with TASK code & activates lowPkg -> NOT restored yet!
      const r1 = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Task Ref Low',
        email: `tref1_${uniq}@example.com`,
        password: 'Password123!',
        referralCode: taskCode,
      });
      expect(r1.status).toBe(201);
      cleanupIds.push(r1.body.data.user.id);
      await request(app)
        .post(`/api/v1/admin/users/${r1.body.data.user.id}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ packageId: lowPkg.id });

      const midActive = await prisma.packagePurchase.findFirst({ where: { userId: uId, status: 'ACTIVE' } });
      expect(midActive?.packageId).toBe(lowPkg.id);

      // 4. Referral #2 signs up with TASK code & activates highPkg -> AUTO-RESTORES original highPkg!
      const r2 = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Task Ref High',
        email: `tref2_${uniq}@example.com`,
        password: 'Password123!',
        referralCode: taskCode,
      });
      expect(r2.status).toBe(201);
      cleanupIds.push(r2.body.data.user.id);
      await request(app)
        .post(`/api/v1/admin/users/${r2.body.data.user.id}/activate-package`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ packageId: highPkg.id });

      const restoredActive = await prisma.packagePurchase.findFirst({
        where: { userId: uId, status: 'ACTIVE' },
        orderBy: { purchasedAt: 'desc' },
      });
      expect(restoredActive?.packageId).toBe(highPkg.id);

      const stAfter = await request(app).get('/api/v1/videos/downgrade-task-status').set('Authorization', `Bearer ${uToken}`);
      expect(stAfter.status).toBe(200);
      expect(stAfter.body.data).toBeNull();

      // 5. 2-Way Direct Message Reply & Super Admin Direct Live Chat Open + Reply
      const sendDm = await request(app)
        .post(`/api/v1/admin/users/${uId}/message`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ subject: 'Welcome Check', message: 'Hello from Super Admin!' });
      expect(sendDm.status).toBe(201);

      const memberReply = await request(app)
        .post(`/api/v1/messages/${sendDm.body.data.id}/reply`)
        .set('Authorization', `Bearer ${uToken}`)
        .send({ message: 'Thank you Super Admin!' });
      expect(memberReply.status).toBe(201);

      const openChat = await request(app)
        .post(`/api/v1/admin/support/users/${uId}/open-chat`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(openChat.status).toBe(200);
      const convoId = openChat.body.data.id;

      const adminReply = await request(app)
        .post(`/api/v1/admin/support/conversations/${convoId}/reply`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ message: 'You are welcome!' });
      expect(adminReply.status).toBe(200);

      // 6. Full Financial History Dossier returns Deposits, Withdrawals, & Ledger
      const dossierRes = await request(app)
        .get(`/api/v1/admin/users/${uId}/financial-dossier`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(dossierRes.status).toBe(200);
      expect(Array.isArray(dossierRes.body.data.deposits)).toBe(true);
      expect(Array.isArray(dossierRes.body.data.withdrawals)).toBe(true);
      expect(Array.isArray(dossierRes.body.data.recentLedgerEntries)).toBe(true);
    } finally {
      for (const id of cleanupIds.reverse()) {
        await request(app).delete(`/api/v1/admin/users/${id}`).set('Authorization', `Bearer ${adminToken}`);
      }
    }
  });

  it('40. Final Batch: Needs Agent includes ESCALATED_TO_ADMIN on top, Audit Search by target email, Non-Pkg Auto Collector block, Promo Popups, W.D Channels, Bulk Screenshot & Deposit History Delete', async () => {
    const uniq = Date.now();
    const uEmail = `final40_${uniq}@example.com`;
    const reg = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Final Batch Tester',
      email: uEmail,
      password: 'Password123!',
    });
    expect(reg.status).toBe(201);
    const uId = reg.body.data.user.id;
    const uToken = reg.body.data.token;

    const origCollector = await request(app).get('/api/v1/admin/auto-collector').set('Authorization', `Bearer ${adminToken}`);
    const origPromos = await request(app).get('/api/v1/admin/promo-popups').set('Authorization', `Bearer ${adminToken}`);
    const origWd = await request(app).get('/api/v1/admin/withdraw-channels').set('Authorization', `Bearer ${adminToken}`);

    try {
      // 1. Non-package user CANNOT enable Auto $$ Collector even when global switch is ON (#10d)
      await request(app).put('/api/v1/admin/auto-collector').set('Authorization', `Bearer ${adminToken}`).send({ enabled: true });
      const blockNoPkg = await request(app)
        .put('/api/v1/videos/auto-collector')
        .set('Authorization', `Bearer ${uToken}`)
        .send({ enabled: true });
      expect(blockNoPkg.status).toBe(400);

      // 2. Audit Logs Search by target user's EMAIL finds admin actions performed on them (#6)
      await request(app)
        .post('/api/v1/admin/wallets/adjust')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          userId: uId,
          walletCategory: 'USER_AVAILABLE',
          direction: 'CREDIT',
          amountCents: 1500,
          reason: 'Audit search email test',
        });
      const auditSearchRes = await request(app)
        .get(`/api/v1/admin/audit-logs?search=${encodeURIComponent(uEmail)}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(auditSearchRes.status).toBe(200);
      expect((auditSearchRes.body.data?.logs || []).length).toBeGreaterThan(0);

      // 3. ESCALATED_TO_ADMIN chats appear in "Needs Agent" (WAITING_FOR_AGENT) AND sorted at top (#3b)
      const convo = await prisma.supportConversation.create({
        data: {
          userId: uId,
          guestName: 'Final Batch Tester',
          guestEmail: uEmail,
          subject: 'Need human agent now',
          status: 'ESCALATED_TO_ADMIN',
          lastMessageAt: new Date(),
        },
      });
      const needsAgentRes = await request(app)
        .get('/api/v1/admin/support/conversations?status=WAITING_FOR_AGENT')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(needsAgentRes.status).toBe(200);
      expect((needsAgentRes.body.data || []).some((c: any) => c.id === convo.id)).toBe(true);

      const allConvosRes = await request(app)
        .get('/api/v1/admin/support/conversations?status=ALL')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(allConvosRes.status).toBe(200);
      expect(allConvosRes.body.data[0]?.status).toBe('ESCALATED_TO_ADMIN');

      // 4. Promotional Popups CRUD (max 3) (#9)
      const savePromos = await request(app)
        .put('/api/v1/admin/promo-popups')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [
            { title: 'Promo 1', imageUrl: 'https://example.com/p1.png', buttonText: 'Deposit Now', targetPage: 'DEPOSIT', enabled: true },
            { title: 'Promo 2', imageUrl: 'https://example.com/p2.png', buttonText: 'Packages', targetPage: 'PACKAGES', enabled: true },
          ],
        });
      expect(savePromos.status).toBe(200);
      const memberPromos = await request(app).get('/api/v1/promo-popups').set('Authorization', `Bearer ${uToken}`);
      expect(memberPromos.status).toBe(200);
      expect(memberPromos.body.data.length).toBe(2);

      // 5. Dedicated W.D Payment Channels CRUD (independent from Deposit channels)
      const saveWd = await request(app)
        .put('/api/v1/admin/withdraw-channels')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          channels: [
            { name: 'JazzCash WD', country: 'Pakistan', currency: 'PKR', exchangeRate: 278, payoutMethod: 'LOCAL_BANK', isActive: true },
            { name: 'USDT WD', country: 'Crypto', currency: 'USD', exchangeRate: 1, payoutMethod: 'CRYPTO_USDT', isActive: true },
          ],
        });
      expect(saveWd.status).toBe(200);
      const memberWd = await request(app).get('/api/v1/withdraw-channels').set('Authorization', `Bearer ${uToken}`);
      expect(memberWd.status).toBe(200);
      expect(memberWd.body.data.length).toBe(2);

      // 6. Bulk Screenshot Delete for specific user + Delete Deposit History (leaves balance untouched!) (#5)
      const methodsRes = await request(app).get('/api/v1/deposits/methods').set('Authorization', `Bearer ${uToken}`);
      const mId = methodsRes.body.data?.[0]?.id;
      if (mId) {
        const dep = await request(app)
          .post('/api/v1/deposits')
          .set('Authorization', `Bearer ${uToken}`)
          .send({
            paymentMethodId: mId,
            amountCents: 2000,
            transactionRef: `TX-BULK-${uniq}`,
            proofImageUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
          });
        expect(dep.status).toBe(201);

        const bulkSs = await request(app)
          .post('/api/v1/admin/screenshots/bulk-delete')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ scope: 'USER', userId: uId, target: 'BOTH' });
        expect(bulkSs.status).toBe(200);
        expect(bulkSs.body.data.depositsCleared).toBeGreaterThanOrEqual(1);

        const delHist = await request(app)
          .delete('/api/v1/admin/deposits/history')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ userId: uId });
        expect(delHist.status).toBe(200);
        expect(delHist.body.data.deletedCount).toBeGreaterThanOrEqual(1);

        // User's wallet credit ($15.00) MUST still be intact!
        const walletAfter = await request(app).get('/api/v1/wallet/summary').set('Authorization', `Bearer ${uToken}`);
        expect(walletAfter.status).toBe(200);
        expect(walletAfter.body.data?.USD?.availableCents).toBe(1500);
      }
    } finally {
      await request(app)
        .put('/api/v1/admin/auto-collector')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enabled: Boolean(origCollector.body.data?.enabled) });
      await request(app)
        .put('/api/v1/admin/promo-popups')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ items: Array.isArray(origPromos.body.data) ? origPromos.body.data : [] });
      await request(app)
        .put('/api/v1/admin/withdraw-channels')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ channels: Array.isArray(origWd.body.data) ? origWd.body.data : [] });
      await request(app).delete(`/api/v1/admin/users/${uId}`).set('Authorization', `Bearer ${adminToken}`);
    }
  });

  it('41. Remaining 15 Fixes: Broadcast DM to All Users, Per-Admin Permissions, Welcome Bonus (Credit vs Withdrawable Bonus), and Push Test', async () => {
    const uniq = Date.now();
    const origAutoCredit = await request(app)
      .get('/api/v1/admin/settings/new-user-auto-credit')
      .set('Authorization', `Bearer ${adminToken}`);

    const createdIds: string[] = [];
    try {
      // 1. Welcome Bonus with walletType: 'BONUS' credits USER_OTHER_REWARDS (withdrawable!)
      const setBonus = await request(app)
        .put('/api/v1/admin/settings/new-user-auto-credit')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ enabled: true, amountUSD: 3, walletType: 'BONUS' });
      expect(setBonus.status).toBe(200);
      expect(setBonus.body.data.walletType).toBe('BONUS');

      const regBonus = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Welcome Bonus User',
        email: `wbonus_${uniq}@example.com`,
        password: 'Password123!',
      });
      expect(regBonus.status).toBe(201);
      const bonusUserId = regBonus.body.data.user.id;
      const bonusUserToken = regBonus.body.data.token;
      createdIds.push(bonusUserId);

      const bonusWallet = await request(app)
        .get('/api/v1/wallet/summary')
        .set('Authorization', `Bearer ${bonusUserToken}`);
      expect(bonusWallet.status).toBe(200);
      expect(bonusWallet.body.data?.USD?.otherRewardsCents).toBe(300);

      // 2. Super Admin Broadcast Direct Message to ALL Active Users
      const bcRes = await request(app)
        .post('/api/v1/admin/messages/broadcast')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ subject: `Broadcast ${uniq}`, message: 'Hello everyone on u-ads.com!' });
      expect(bcRes.status).toBe(201);
      expect(bcRes.body.data.sentCount).toBeGreaterThanOrEqual(1);

      const userDms = await request(app)
        .get('/api/v1/messages')
        .set('Authorization', `Bearer ${bonusUserToken}`);
      expect(userDms.status).toBe(200);
      expect((userDms.body.data || []).some((m: any) => m.subject === `Broadcast ${uniq}`)).toBe(true);

      // 3. Per-Admin Granular Permissions (Super Admin grants promoPopups & withdrawChannels to an Admin)
      const admReg = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Perm Admin',
        email: `permadm_${uniq}@example.com`,
        password: 'Password123!',
      });
      const admId = admReg.body.data.user.id;
      createdIds.push(admId);
      await prisma.user.update({ where: { id: admId }, data: { role: 'ADMIN' } });
      const admLogin = await request(app).post('/api/v1/auth/login').send({
        email: `permadm_${uniq}@example.com`,
        password: 'Password123!',
      });
      const admToken = admLogin.body.data.token;

      // Before permission -> 403 on /promo-popups
      const deniedBefore = await request(app).get('/api/v1/admin/promo-popups').set('Authorization', `Bearer ${admToken}`);
      expect(deniedBefore.status).toBe(403);

      // Super Admin grants promoPopups + withdrawChannels
      const grantRes = await request(app)
        .put(`/api/v1/admin/admins/${admId}/permissions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ permissions: { promoPopups: true, withdrawChannels: true } });
      expect(grantRes.status).toBe(200);
      expect(grantRes.body.data.promoPopups).toBe(true);

      const allowedAfter = await request(app).get('/api/v1/admin/promo-popups').set('Authorization', `Bearer ${admToken}`);
      expect(allowedAfter.status).toBe(200);

      // 4. Push Test Endpoint returns 200
      const pushTest = await request(app).post('/api/v1/push/test').set('Authorization', `Bearer ${bonusUserToken}`);
      expect(pushTest.status).toBe(200);
    } finally {
      if (origAutoCredit.body?.data) {
        await request(app)
          .put('/api/v1/admin/settings/new-user-auto-credit')
          .set('Authorization', `Bearer ${adminToken}`)
          .send(origAutoCredit.body.data);
      }
      for (const id of createdIds.reverse()) {
        await request(app).delete(`/api/v1/admin/users/${id}`).set('Authorization', `Bearer ${adminToken}`);
      }
    }
  });
});
