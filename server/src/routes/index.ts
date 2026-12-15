import { Router } from 'express';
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

router.post('/messages/:id/read', authenticate, async (req, res, next) => {
  try {
    await AdminService.markDirectMessageRead(req.user!.userId, req.params.id);
    res.json({ success: true });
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
