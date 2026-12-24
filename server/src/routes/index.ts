import { Router } from 'express';
import prisma from '../lib/prisma.js';
import authRoutes from './auth.routes.js';
import packageRoutes from './package.routes.js';
import videoRoutes from './video.routes.js';
import walletRoutes from './wallet.routes.js';
import paymentRoutes from './payment.routes.js';
import withdrawalRoutes from './withdrawal.routes.js';
import referralRoutes from './referral.routes.js';
import adminRoutes from './admin.routes.js';
import supportRoutes from './support.routes.js';
import notificationRoutes from './notification.routes.js';
import { CompanyDocumentService } from '../services/companyDocument.service.js';
import { AdminService } from '../services/admin.service.js';
import { ReferralService } from '../services/referral.service.js';
import { PushService } from '../services/push.service.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/packages', packageRoutes);
router.use('/videos', videoRoutes);
router.use('/wallet', walletRoutes);
router.use('/payments', paymentRoutes);
router.use('/withdrawals', withdrawalRoutes);
router.use('/referrals', referralRoutes);
router.use('/admin', adminRoutes);
router.use('/support', supportRoutes);
router.use('/notifications', notificationRoutes);

// Public Verified Corporate Documents & Licenses
router.get('/documents', async (req, res, next) => {
  try {
    const docs = await CompanyDocumentService.getPublicDocuments();
    res.json({ success: true, data: docs });
  } catch (err) {
    next(err);
  }
});

// Public Landing Page Content (Editable by Admin)
router.get('/landing-content', async (req, res, next) => {
  try {
    const content = await AdminService.getLandingContent();
    res.json({ success: true, data: content });
  } catch (err) {
    next(err);
  }
});

// Public Theme, Language & CMS Banner/Company Config (Parts 1, 2, 5e, 14, 16)
router.get('/theme-config', async (req, res, next) => {
  try {
    const [defaultTheme, landingContent] = await Promise.all([
      AdminService.getDefaultTheme(),
      AdminService.getLandingContent(),
    ]);
    const lc: any = landingContent || {};
    res.json({
      success: true,
      data: {
        defaultTheme,
        authBannerImageUrl: lc.authBannerImageUrl || '',
        authBannerHidden: Boolean(lc.authBannerHidden),
        referralBannerImageUrl: lc.referralBannerImageUrl || '',
        companyInfoEnabled: lc.companyInfoEnabled !== false,
        companyInfoButtonText: lc.companyInfoButtonText || 'Verified Company Details',
        authBottomBannerImageUrl: lc.authBottomBannerImageUrl || '',
        authBottomBannerLink: lc.authBottomBannerLink || '',
        authBottomBannerOnSignup: lc.authBottomBannerOnSignup !== false,
        packagesBannerTitle: lc.packagesBannerTitle || 'Lifetime Packages (USD)',
        packagesBannerSubtitle:
          lc.packagesBannerSubtitle ||
          'Pay once and stay a member for life. Upgrading charges only the price difference between your current plan and the new tier.',
        halalSectionTitle: lc.halalSectionTitle || 'How Your Earnings Work (Halal 95% Ad-Revenue Share)',
        halalSectionBody:
          lc.halalSectionBody ||
          'You earn money by watching ads. Advertisers pay U-Ads to show their ads to our members. 95% of the money advertisers pay is shared with the members who watch those ads — that is where your earnings come from, and that is what makes them halal. The bigger your package, the bigger your share of every ad you watch. Your package is a lifetime subscription: watch ads, and keep earning.',
        rewardCycleText: lc.rewardCycleText || 'Rewards run on an 8 PM to 8 PM cycle',
        hideVideoCardRewards: Boolean(lc.hideVideoCardRewards),
        hideUnlockedVideoRewards:
          lc.hideUnlockedVideoRewards !== undefined
            ? Boolean(lc.hideUnlockedVideoRewards)
            : Boolean(lc.hideVideoCardRewards),
        hideLockedVideoRewards:
          lc.hideLockedVideoRewards !== undefined
            ? Boolean(lc.hideLockedVideoRewards)
            : Boolean(lc.hideVideoCardRewards),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Item #18: Public Fixed Currency Exchange Rates (Super Admin editable)
router.get('/currency-rates', async (req, res, next) => {
  try {
    const { PaymentService, SUPPORTED_CHANNEL_CURRENCIES } = await import('../services/payment.service.js');
    const rates = await PaymentService.getCurrencyRates();
    res.json({
      success: true,
      data: {
        rates,
        currencies: Object.entries(SUPPORTED_CHANNEL_CURRENCIES).map(([code, info]) => ({
          code,
          label: info.label,
          country: info.country,
          rate: rates[code] ?? info.defaultRate,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Active Live Activity Popups (Member Homepage Loop)
router.get('/live-popups', async (req, res, next) => {
  try {
    const data = await AdminService.getLivePopups(true);
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
});

// Item #32: Public/Member visible Community Buttons (only ON + non-empty URL)
router.get('/community-buttons', async (req, res, next) => {
  try {
    const buttons = await AdminService.getCommunityButtons(true);
    res.json({ success: true, data: buttons });
  } catch (err) {
    next(err);
  }
});

// Item #9 & #12: Public single-source-of-truth Referral Commission Rates & Rank Table for Landing/Packages
router.get('/referral-rates', async (req, res, next) => {
  try {
    const cfg = await ReferralService.getReferralConfig();
    const rateVals = Object.values(cfg.commissionRates || {})
      .map((v: any) => Number(v))
      .filter((n) => Number.isFinite(n) && n > 0);
    res.json({
      success: true,
      data: {
        commissionRates: cfg.commissionRates,
        minRatePercent: rateVals.length ? Math.min(...rateVals) : 5,
        maxRatePercent: rateVals.length ? Math.max(...rateVals) : 15,
        ranks: cfg.ranks,
      },
    });
  } catch (err) {
    next(err);
  }
});

// Member Direct Messages from Admin (Proactive Admin Push + Screenshot)
router.get('/messages', authenticate, async (req, res, next) => {
  try {
    const msgs = await AdminService.getDirectMessagesForUser(req.user!.userId);
    res.json({ success: true, data: msgs });
  } catch (err) {
    next(err);
  }
});

router.get('/messages/ringing-config', authenticate, async (_req, res, next) => {
  try {
    const enabled = await AdminService.getAdminMessageRingingEnabled();
    res.json({ success: true, data: { enabled } });
  } catch (err) {
    next(err);
  }
});

// W3C Web Push Notifications for Installed PWA App Shortcut Users (Item #10)
router.get('/push/vapid-public-key', authenticate, async (_req, res, next) => {
  try {
    const publicKey = await PushService.getPublicKey();
    res.json({ success: true, data: { publicKey } });
  } catch (err) {
    next(err);
  }
});

router.post('/push/subscribe', authenticate, async (req, res, next) => {
  try {
    const { subscription, isInstalledApp } = req.body || {};
    const result = await PushService.subscribe(
      req.user!.userId,
      subscription,
      Boolean(isInstalledApp),
      String(req.headers['user-agent'] || '')
    );
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(err.statusCode || 400).json({
      success: false,
      error: { message: err.message || 'Failed to subscribe to push notifications.' },
    });
  }
});

router.post('/push/unsubscribe', authenticate, async (req, res, next) => {
  try {
    const result = await PushService.unsubscribe(req.user!.userId, req.body?.endpoint);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
});

router.post('/messages/:id/read', authenticate, async (req, res, next) => {
  try {
    await AdminService.markDirectMessageRead(req.user!.userId, req.params.id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// Member 2-way Reply to an Admin / Super Admin Direct Message -> creates/appends to Live Support conversation & notifies Admins!
router.post('/messages/:id/reply', authenticate, async (req, res, next) => {
  try {
    const replyText = String(req.body?.message || '').trim();
    if (!replyText) {
      return res.status(400).json({ success: false, error: { message: 'Reply message cannot be empty.' } });
    }
    const dm = await prisma.adminDirectMessage.findFirst({
      where: { id: req.params.id, recipientId: req.user!.userId },
    });
    if (!dm) {
      return res.status(404).json({ success: false, error: { message: 'Direct message not found.' } });
    }
    await AdminService.markDirectMessageRead(req.user!.userId, dm.id);

    const member = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: { id: true, fullName: true, email: true },
    });

    let convo = await prisma.supportConversation.findFirst({
      where: { userId: req.user!.userId, status: { not: 'CLOSED' } },
      orderBy: { lastMessageAt: 'desc' },
    });
    if (!convo) {
      convo = await prisma.supportConversation.create({
        data: {
          userId: req.user!.userId,
          guestName: member?.fullName || 'Member',
          guestEmail: member?.email || null,
          subject: `Re: ${dm.subject}`,
          status: 'WAITING_AGENT',
          lastMessageAt: new Date(),
        },
      });
    } else {
      await prisma.supportConversation.update({
        where: { id: convo.id },
        data: {
          status: convo.status === 'BOT_ACTIVE' ? 'WAITING_AGENT' : convo.status,
          lastMessageAt: new Date(),
        },
      });
    }

    const msg = await prisma.supportMessage.create({
      data: {
        conversationId: convo.id,
        senderType: 'USER',
        senderId: req.user!.userId,
        senderName: member?.fullName || 'Member',
        message: `[Reply to "${dm.subject}"]: ${replyText}`,
      },
    });

    res.status(201).json({ success: true, data: { conversationId: convo.id, message: msg }, message: 'Reply sent to Administration!' });
  } catch (err) {
    next(err);
  }
});

// Public/Member Promotional Popups (Up to 3, shown on login/signup)
router.get('/promo-popups', authenticate, async (_req, res, next) => {
  try {
    const items = await AdminService.getPromoPopups(true);
    res.json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
});

// Member Active W.D Payment Channels (Separate from Deposit Channels)
router.get('/withdraw-channels', authenticate, async (_req, res, next) => {
  try {
    const channels = await AdminService.getWithdrawChannels(true);
    res.json({ success: true, data: channels });
  } catch (err) {
    next(err);
  }
});

// Item #14: Member Push Test Notification (sends a real Web Push with U-Ads "U" icon to user's subscribed phone/browser)
router.post('/push/test', authenticate, async (req, res, next) => {
  try {
    const { PushService } = await import('../services/push.service.js');
    const result = await PushService.sendAdminMessagePush(req.user!.userId, {
      title: 'u-ads.com — Push Notification Active',
      body: 'Great! You will receive u-ads.com alerts directly on your notification bar.',
      dmId: `test-${Date.now()}`,
    });
    res.json({
      success: true,
      data: result,
      message:
        result.sent > 0
          ? 'Test push notification sent to your device!'
          : 'Push permission is enabled, but no active subscription was found yet. Click Enable Push first.',
    });
  } catch (err) {
    next(err);
  }
});

// Health check endpoint
router.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'U-Ads API',
    timestamp: new Date().toISOString(),
    uptimeSeconds: process.uptime(),
  });
});

export default router;
