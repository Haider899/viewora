import { Router } from 'express';
import {
  AdminController,
  reviewDepositSchema,
  reviewWithdrawalSchema,
  updateSettingSchema,
  updateUserStatusSchema,
} from '../controllers/admin.controller.js';
import {
  SupportController,
  adminReplySchema,
  adminStatusSchema,
} from '../controllers/support.controller.js';
import {
  AdminVideoController,
  createVideoSchema,
  updateVideoSchema,
} from '../controllers/adminVideo.controller.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import { UserRole } from '../types/index.js';
import { CompanyDocumentService } from '../services/companyDocument.service.js';
import { AccountLevelService } from '../services/accountLevel.service.js';
import { AdminService } from '../services/admin.service.js';
import { PackageService } from '../services/package.service.js';
import { PaymentService } from '../services/payment.service.js';
import { WithdrawalService } from '../services/withdrawal.service.js';
import { ReferralService } from '../services/referral.service.js';
import { NotificationService } from '../services/notification.service.js';
import { SupportService } from '../services/support.service.js';
import { AutomationService } from '../services/automation.service.js';
import prisma from '../lib/prisma.js';
import { probeVideoDurationSeconds } from '../utils/videoDuration.js';

const router = Router();

// Protect all admin routes with authentication
router.use(authenticate);

// Item #11: Allow SUPER_ADMIN always, OR an ADMIN individually granted this permission by Super Admin
const requireSuperAdminOrPerm = (permKey: 'depositChannels' | 'withdrawChannels' | 'promoPopups' | 'deposits' | 'withdrawals' | 'filtersHistory' | 'users' | 'support') => {
  return async (req: any, res: any, next: any) => {
    if (req.user?.role === UserRole.SUPER_ADMIN) return next();
    if (req.user?.role === UserRole.ADMIN) {
      try {
        const perms = await AdminService.getAdminPermissions(req.user.userId);
        if (perms && (perms as any)[permKey]) return next();
      } catch {}
    }
    return res.status(403).json({
      success: false,
      error: { code: 'FORBIDDEN', message: 'You do not have permission for this section.' },
    });
  };
};

// KPIs & Analytics (Super Admin & Admin)
router.get(
  '/kpis',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  AdminController.getKpis
);

// User Management (Super Admin & Admin ONLY — Support Agents are strictly scoped to chatting member only!)
router.get(
  '/users',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  AdminController.getUsers
);
router.get(
  '/users/ip-groups',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const search = req.query.search as string | undefined;
      const groups = await AdminService.getIpGroups(search);
      res.json({ success: true, data: groups });
    } catch (err) {
      next(err);
    }
  }
);
router.post(
  '/users/:id/message',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const dm = await AdminService.sendDirectMessageToUser(
        req.user!.userId,
        req.params.id,
        req.body
      );
      res.status(201).json({ success: true, data: dm, message: 'Message & push notification sent to user.' });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: { message: err.message || 'Failed to send direct message.' },
      });
    }
  }
);
router.get(
  '/users/:id/messages',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      const msgs = await AdminService.getDirectMessagesForUser(req.params.id);
      res.json({ success: true, data: msgs });
    } catch (err) {
      next(err);
    }
  }
);
router.get(
  '/direct-message-ringing',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (_req, res, next) => {
    try {
      const enabled = await AdminService.getAdminMessageRingingEnabled();
      res.json({ success: true, data: { enabled } });
    } catch (err) {
      next(err);
    }
  }
);
router.put(
  '/direct-message-ringing',
  requireRole(UserRole.SUPER_ADMIN),
  async (req, res, next) => {
    try {
      const enabled = Boolean(req.body?.enabled);
      const saved = await AdminService.setAdminMessageRingingEnabled(req.user!.userId, enabled);
      res.json({
        success: true,
        data: { enabled: saved },
        message: saved
          ? 'Admin message ringing turned ON for users.'
          : 'Admin message ringing turned OFF (messages will arrive silently).',
      });
    } catch (err) {
      next(err);
    }
  }
);
router.get(
  '/users/:userId/financial-dossier',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  AdminController.getUserFinancialDossier
);
router.patch(
  '/users/:id/status',
  requireRole(UserRole.SUPER_ADMIN),
  validateRequest(updateUserStatusSchema),
  AdminController.updateUserStatus
);

// Finance Review: Deposits (Super Admin & Admin ONLY. Support excluded!)
router.get(
  '/deposits',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  AdminController.getDeposits
);
router.post(
  '/deposits/:id/review',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  validateRequest(reviewDepositSchema),
  AdminController.reviewDeposit
);

// Finance Review: Withdrawals (Super Admin & Admin ONLY)
router.get(
  '/withdrawals',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  AdminController.getWithdrawals
);
router.post(
  '/withdrawals/:id/review',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  validateRequest(reviewWithdrawalSchema),
  AdminController.reviewWithdrawal
);

// Payment Channels Management (SUPER_ADMIN ONLY — Item #7 & #13)
router.get(
  '/payment-methods/logs',
  requireRole(UserRole.SUPER_ADMIN),
  async (req, res, next) => {
    try {
      const logs = await PaymentService.getPaymentMethodLogs(60);
      res.json({ success: true, data: logs });
    } catch (err) { next(err); }
  }
);
router.get(
  '/payment-methods',
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.getPaymentMethods
);
router.post(
  '/payment-methods',
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.createPaymentMethod
);
router.put(
  '/payment-methods/:id',
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.updatePaymentMethod
);
router.delete(
  '/payment-methods/:id',
  requireRole(UserRole.SUPER_ADMIN),
  AdminController.deletePaymentMethod
);

// Wallet Management (SUPER_ADMIN: full Credit/Debit on all wallets; ADMIN: ONLY Credit to USER_AVAILABLE — Item #19!)
router.post(
  '/wallets/adjust',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (req, res, next) => {
    try {
      if (req.user!.role === UserRole.ADMIN) {
        if (req.body?.walletCategory !== 'USER_AVAILABLE' || req.body?.direction !== 'CREDIT') {
          return res.status(403).json({
            success: false,
            error: { message: 'Admin accounts may only add Credit Balance (CREDIT to USER_AVAILABLE).' },
          });
        }
      }
      const result = await AdminService.adjustUserWallet(req.user!.userId, req.body);
      res.json({ success: true, data: result, message: 'Wallet adjusted and recorded in audit ledger.' });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: { message: err.message || 'Wallet adjustment failed.' },
      });
    }
  }
);

// Item #19 & Client Update: Admin & Super Admin package activation / upgrade / downgrade + optional recovery task
router.post(
  '/users/:id/activate-package',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (req, res) => {
    try {
      const { packageId, downgradeTask } = req.body;
      if (!packageId) {
        return res.status(400).json({ success: false, error: { message: 'packageId is required.' } });
      }
      const purchase = await PackageService.adminActivatePackageForUser(
        req.user!.userId,
        req.params.id,
        packageId,
        downgradeTask
      );
      res.json({
        success: true,
        data: purchase,
        message: `${purchase.packageName} plan updated for member.`,
      });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: { message: err.message || 'Failed to update package.' },
      });
    }
  }
);

// Super Admin & Admin: Open or create a direct 2-way Live Chat thread with ANY user so they can message & reply immediately
router.post(
  '/support/users/:userId/open-chat',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN),
  async (req, res) => {
    try {
      const targetUser = await prisma.user.findUnique({
        where: { id: req.params.userId },
        select: { id: true, fullName: true, email: true },
      });
      if (!targetUser) {
        return res.status(404).json({ success: false, error: { message: 'Member not found.' } });
      }
      let convo = await prisma.supportConversation.findFirst({
        where: { userId: targetUser.id, status: { not: 'CLOSED' } },
        orderBy: { lastMessageAt: 'desc' },
        include: {
          messages: { orderBy: { createdAt: 'asc' } },
          user: { select: { id: true, fullName: true, email: true, role: true } },
          assignedTo: { select: { id: true, fullName: true, role: true } },
        },
      });
      if (!convo) {
        convo = await prisma.supportConversation.create({
          data: {
            userId: targetUser.id,
            guestName: targetUser.fullName,
            guestEmail: targetUser.email,
            subject: `Direct Chat with ${targetUser.fullName}`,
            status: 'AGENT_ACTIVE',
            assignedToId: req.user!.userId,
            lastMessageAt: new Date(),
          },
          include: {
            messages: { orderBy: { createdAt: 'asc' } },
            user: { select: { id: true, fullName: true, email: true, role: true } },
            assignedTo: { select: { id: true, fullName: true, role: true } },
          },
        });
      }
      res.json({ success: true, data: convo });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: { message: err.message || 'Failed to open chat with member.' },
      });
    }
  }
);

// Item #18: Fixed Currency Exchange Rates Management (SUPER_ADMIN ONLY)
router.put('/currency-rates', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const rates = await PaymentService.updateCurrencyRates(req.user!.userId, req.body.rates || req.body);
    res.json({ success: true, data: rates, message: 'Fixed exchange rates saved and synced.' });
  } catch (err) {
    next(err);
  }
});

// Withdrawal Limits Management (GET for Admin & Super Admin; PUT strictly SUPER_ADMIN ONLY)
router.get('/withdrawal-limits', requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN), async (req, res, next) => {
  try {
    const limits = await WithdrawalService.getWithdrawalLimits();
    res.json({ success: true, data: limits });
  } catch (err) {
    next(err);
  }
});

router.put('/withdrawal-limits', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const limits = await WithdrawalService.updateWithdrawalLimits(req.user!.userId, req.body);
    res.json({ success: true, data: limits, message: 'Withdrawal limits updated and enforced immediately.' });
  } catch (err) {
    next(err);
  }
});

// Packages & Access CRUD Management (SUPER_ADMIN ONLY — static routes MUST precede /:id!)
router.put('/packages/reward-matrix', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const results = await PackageService.updateVideoRewardMatrix(req.user!.userId, req.body.matrix || req.body);
    res.json({ success: true, data: results, message: 'Per-plan video reward percentages saved!' });
  } catch (err) { next(err); }
});

router.post('/packages/settle-daily-bonuses', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const result = await PackageService.settlePackageDailyBonuses(req.user!.userId);
    res.json({ success: true, data: result, message: `Daily package bonuses settled for ${result.settledCount} members.` });
  } catch (err) { next(err); }
});

router.get('/packages', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const pkgs = await PackageService.getAllPackages(false);
    res.json({ success: true, data: pkgs });
  } catch (err) { next(err); }
});

router.post('/packages', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const pkg = await PackageService.createPackage(req.user!.userId, req.body);
    res.status(201).json({ success: true, data: pkg, message: 'Package created successfully.' });
  } catch (err) { next(err); }
});

router.put('/packages/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const pkg = await PackageService.updatePackage(req.user!.userId, req.params.id, req.body);
    res.json({ success: true, data: pkg, message: 'Package updated successfully.' });
  } catch (err) { next(err); }
});

router.delete('/packages/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const pkg = await PackageService.deletePackage(req.user!.userId, req.params.id);
    res.json({ success: true, data: pkg, message: 'Package removed/deactivated.' });
  } catch (err) { next(err); }
});

// Referrals & Ranks Configuration
router.get('/referral-config', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await ReferralService.getReferralConfig();
    res.json({ success: true, data: cfg });
  } catch (err) { next(err); }
});

router.put('/referral-config', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await ReferralService.updateReferralConfig(req.user!.userId, req.body);
    res.json({ success: true, data: cfg, message: 'Referral & Rank configuration updated.' });
  } catch (err) { next(err); }
});

// Rewards & Bonuses Configuration
router.get('/bonus-settings', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const settings = await AdminService.getBonusSettings();
    res.json({ success: true, data: settings });
  } catch (err) { next(err); }
});

router.put('/bonus-settings', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const settings = await AdminService.updateBonusSettings(req.user!.userId, req.body);
    res.json({ success: true, data: settings, message: 'Bonus settings saved successfully.' });
  } catch (err) { next(err); }
});

// Notification Settings Management
router.get('/notification-settings', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const settings = await NotificationService.getSettings();
    res.json({ success: true, data: settings });
  } catch (err) { next(err); }
});

router.put('/notification-settings', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const settings = await NotificationService.updateSettings(req.user!.userId, req.body);
    res.json({ success: true, data: settings, message: 'Notification preferences updated.' });
  } catch (err) { next(err); }
});

// Landing Page CMS Content Management
router.get('/landing-content', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const content = await AdminService.getLandingContent();
    res.json({ success: true, data: content });
  } catch (err) { next(err); }
});

router.put('/landing-content', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const content = await AdminService.updateLandingContent(req.user!.userId, req.body);
    res.json({ success: true, data: content, message: 'Landing page content updated successfully.' });
  } catch (err) { next(err); }
});

// Financial & Operational Reports (Super Admin ONLY)
router.get('/reports', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const report = await AdminService.getReportsSummary(req.query.from as string, req.query.to as string);
    res.json({ success: true, data: report });
  } catch (err) { next(err); }
});

// System Settings (Super Admin ONLY)
router.get('/settings', requireRole(UserRole.SUPER_ADMIN), AdminController.getSettings);
router.put(
  '/settings',
  requireRole(UserRole.SUPER_ADMIN),
  validateRequest(updateSettingSchema),
  AdminController.updateSetting
);

// Immutable Audit Logs (Super Admin ONLY — read-only, never editable or deletable)
router.get('/audit-logs', requireRole(UserRole.SUPER_ADMIN), AdminController.getAuditLogs);

// Live Chat & Support Ticket Desk & Agent Management
router.get(
  '/support/conversations',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT),
  SupportController.adminGetConversations
);
router.get(
  '/support/conversations/:id',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT),
  SupportController.adminGetConversation
);
router.post(
  '/support/conversations/:id/reply',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT),
  validateRequest(adminReplySchema),
  SupportController.adminReply
);
router.patch(
  '/support/conversations/:id/status',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT),
  validateRequest(adminStatusSchema),
  SupportController.adminUpdateStatus
);
router.post(
  '/support/conversations/:id/escalate-to-admin',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT),
  SupportController.adminEscalateToSuperAdmin
);
router.patch(
  '/support/conversations/:id/assign',
  requireRole(UserRole.SUPER_ADMIN),
  async (req, res, next) => {
    try {
      const { agentId } = req.body;
      const updated = await SupportService.adminAssignConversation({
        conversationId: req.params.id,
        agentId,
        adminId: req.user!.userId,
      });
      res.json({ success: true, data: updated, message: 'Conversation assigned successfully.' });
    } catch (err: any) {
      res.status(err.statusCode || 400).json({
        success: false,
        error: { message: err.message || 'Failed to assign conversation.' },
      });
    }
  }
);

// Support Agent Management (Create / List / Activate-Deactivate / Remove - Max 10 Agents)
router.get('/support/agents', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const agents = await AdminService.getSupportAgents();
    res.json({ success: true, data: agents });
  } catch (err) { next(err); }
});

router.post('/support/agents', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const agent = await AdminService.createSupportAgent(req.user!.userId, req.body);
    res.status(201).json({ success: true, data: agent, message: 'Support agent added successfully.' });
  } catch (err: any) {
    res.status(err.statusCode || 400).json({ success: false, error: { message: err.message || 'Failed to add agent' } });
  }
});

router.delete('/support/agents/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const result = await AdminService.removeSupportAgent(req.user!.userId, req.params.id);
    res.json({ success: true, data: result, message: 'Support agent removed.' });
  } catch (err) { next(err); }
});

router.patch('/support/agents/:id/status', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const { status } = req.body;
    const result = await AdminService.toggleSupportAgentStatus(req.user!.userId, req.params.id, status);
    res.json({ success: true, data: result, message: `Support agent marked ${status}.` });
  } catch (err) { next(err); }
});

router.post('/support/agents/:id/reset-password', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const nextPassword = req.body.newPassword || req.body.password;
    const result = await AdminService.resetSupportAgentPassword(req.user!.userId, req.params.id, nextPassword);
    res.json({ success: true, data: result, message: `Password reset for ${result.fullName}.` });
  } catch (err: any) {
    res.status(err.statusCode || 400).json({ success: false, error: { message: err.message || 'Password reset failed.' } });
  }
});

router.put('/support/agent-status', requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT), async (req, res, next) => {
  try {
    const { status } = req.body;
    const result = await AdminService.updateAgentAvailability(req.user!.userId, status);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
});

// Part 3 #1: Scoped Read-Only Member Summary for the currently chatting member ONLY
router.get(
  '/support/conversations/:id/member-summary',
  requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT),
  async (req, res, next) => {
    try {
      const summary = await SupportService.getChattingMemberSummary(req.params.id);
      res.json({ success: true, data: summary });
    } catch (err) {
      next(err);
    }
  }
);

// Part 2 #3: Super Admin Default Website Theme (orange | green)
router.put('/default-theme', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const theme = req.body?.theme === 'green' ? 'green' : 'orange';
    const result = await AdminService.updateDefaultTheme(req.user!.userId, theme);
    res.json({ success: true, data: result, message: `Default platform theme updated to ${theme}.` });
  } catch (err) {
    next(err);
  }
});

// Part 4 #1: Trigger Daily 24h Referral Commission Settlement (idempotent per cycle)
router.post('/referrals/settle-daily', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const result = await ReferralService.settleDailyReferralCommissions({
      cycleKey: req.body?.cycleKey,
      useCurrentCycle: Boolean(req.body?.useCurrentCycle),
      executedById: req.user!.userId,
    });
    res.json({
      success: true,
      data: result,
      message: `Daily referral commission settlement complete (${result.settledCount} payout(s)).`,
    });
  } catch (err) {
    next(err);
  }
});

// Part 6: Server-side Video Duration Probe (MP4 mvhd / YouTube) — SUPER_ADMIN ONLY
router.post(
  '/videos/probe-duration',
  requireRole(UserRole.SUPER_ADMIN),
  async (req, res) => {
    try {
      const url = typeof req.body?.videoUrl === 'string' ? req.body.videoUrl.trim() : '';
      if (!url) {
        return res.status(400).json({ success: false, error: { message: 'videoUrl is required.' } });
      }
      const durationSeconds = await probeVideoDurationSeconds(url);
      res.json({ success: true, data: { durationSeconds } });
    } catch {
      res.json({ success: true, data: { durationSeconds: null } });
    }
  }
);

// Video Management & User Assignments (SUPER_ADMIN ONLY)
router.get(
  '/videos',
  requireRole(UserRole.SUPER_ADMIN),
  AdminVideoController.getVideos
);
router.post(
  '/videos',
  requireRole(UserRole.SUPER_ADMIN),
  validateRequest(createVideoSchema),
  AdminVideoController.createVideo
);
router.put(
  '/videos/:id',
  requireRole(UserRole.SUPER_ADMIN),
  validateRequest(updateVideoSchema),
  AdminVideoController.updateVideo
);
router.delete(
  '/videos/:id',
  requireRole(UserRole.SUPER_ADMIN),
  AdminVideoController.deleteVideo
);

// Company Documents & Public Credentials
router.get('/documents', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const docs = await CompanyDocumentService.getAllDocumentsAdmin();
    res.json({ success: true, data: docs });
  } catch (err) { next(err); }
});
router.post('/documents', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const doc = await CompanyDocumentService.createDocument(req.body);
    res.json({ success: true, data: doc });
  } catch (err) { next(err); }
});
router.put('/documents/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const doc = await CompanyDocumentService.updateDocument(req.params.id, req.body);
    res.json({ success: true, data: doc });
  } catch (err) { next(err); }
});
router.delete('/documents/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const doc = await CompanyDocumentService.deleteDocument(req.params.id);
    res.json({ success: true, data: doc });
  } catch (err) { next(err); }
});

// Account Level Configuration & Manual Adjustment
router.get('/levels', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const levels = await AccountLevelService.getAllLevels();
    res.json({ success: true, data: levels });
  } catch (err) { next(err); }
});
router.put('/levels/:levelKey', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const updated = await AccountLevelService.updateLevel(req.params.levelKey, req.body);
    res.json({ success: true, data: updated });
  } catch (err) { next(err); }
});
router.post('/users/:id/level', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const { newLevel, reason } = req.body;
    const result = await AccountLevelService.manualAdjustUserLevel(
      req.params.id,
      newLevel,
      reason || 'Manual Admin Adjustment',
      req.user!.userId
    );
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
});

// Account Lock / Unlock Presets (SUPER_ADMIN ONLY — Item #19)
router.post('/users/:id/lock', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const { durationDays, reason } = req.body;
    const result = await AccountLevelService.lockUserAccount(
      req.params.id,
      parseInt(durationDays) || 60,
      reason || 'Account policy lock',
      req.user!.userId
    );
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
});
router.post('/users/:id/unlock', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const { reason } = req.body;
    const result = await AccountLevelService.unlockUserAccount(
      req.params.id,
      reason || 'Early unlock authorization',
      req.user!.userId
    );
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
});

// User Role Management
router.post('/users/:id/role', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const { role, reason } = req.body;
    const result = await AdminService.updateUserRole(
      req.user!.userId,
      req.params.id,
      role,
      reason
    );
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(err.statusCode || 400).json({
      success: false,
      error: { message: err.message || 'Failed to update user role' },
    });
  }
});

// Daily Level Bonus Batch Execution & History (SUPER_ADMIN ONLY)
router.get('/bonuses/batches', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const data = await AccountLevelService.getDailyBonusBatches();
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

router.post('/bonuses/daily-batch', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const result = await AccountLevelService.processDailyLevelBonuses(req.user!.userId);
    res.json({ success: true, data: result });
  } catch (err) { next(err); }
});

// Live Activity Popups Management (SUPER_ADMIN ONLY)
router.get('/live-popups', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const data = await AdminService.getLivePopups(false);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

router.post('/live-popups', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const item = await AdminService.createLivePopup(req.user!.userId, req.body);
    res.status(201).json({ success: true, data: item, message: 'Live activity popup added.' });
  } catch (err) { next(err); }
});

router.put('/live-popups/settings', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const settings = await AdminService.updateLivePopupSettings(req.user!.userId, req.body);
    res.json({ success: true, data: settings, message: 'Live activity popup settings saved.' });
  } catch (err) { next(err); }
});

router.put('/live-popups/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const item = await AdminService.updateLivePopup(req.user!.userId, req.params.id, req.body);
    res.json({ success: true, data: item, message: 'Live activity popup updated.' });
  } catch (err) { next(err); }
});

router.delete('/live-popups/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    await AdminService.deleteLivePopup(req.user!.userId, req.params.id);
    res.json({ success: true, message: 'Live activity popup deleted.' });
  } catch (err) { next(err); }
});

router.put('/live-popups-settings', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const settings = await AdminService.updateLivePopupSettings(req.user!.userId, req.body);
    res.json({ success: true, data: settings, message: 'Live activity popup settings saved.' });
  } catch (err) { next(err); }
});

// Item #21: Permanent User Delete — SUPER_ADMIN ONLY!
router.delete('/users/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const result = await AdminService.deleteUserAccount(req.user!.userId, req.params.id);
    res.json({ success: true, data: result, message: `User "${result.fullName}" permanently deleted.` });
  } catch (err: any) {
    res.status(err.statusCode || 400).json({ success: false, error: { message: err.message || 'Failed to delete user.' } });
  }
});

// Item #23: Admin / Super Admin Password Powers
router.post('/users/:id/password', requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN), async (req, res, next) => {
  try {
    const nextPw = req.body.newPassword || req.body.password;
    const result = await AdminService.adminChangeUserPassword(
      req.user!.userId,
      req.user!.role,
      req.params.id,
      nextPw
    );
    res.json({ success: true, data: result, message: `Password updated for ${result.fullName}.` });
  } catch (err: any) {
    res.status(err.statusCode || 400).json({ success: false, error: { message: err.message || 'Failed to update password.' } });
  }
});

// Item #3: Automatic Credit for All New Users (Super Admin Only)
router.get('/settings/new-user-auto-credit', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await AdminService.getNewUserAutoCredit();
    res.json({ success: true, data: cfg });
  } catch (err) { next(err); }
});

router.put('/settings/new-user-auto-credit', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await AdminService.updateNewUserAutoCredit(req.user!.userId, req.body);
    res.json({ success: true, data: cfg, message: 'New user automatic credit setting saved.' });
  } catch (err) { next(err); }
});

// Item #28: Chat Auto-Removal Retention Settings
router.get('/settings/chat-retention', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await AdminService.getChatRetentionSettings();
    res.json({ success: true, data: cfg });
  } catch (err) { next(err); }
});

router.put('/settings/chat-retention', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await AdminService.updateChatRetentionSettings(req.user!.userId, req.body);
    res.json({ success: true, data: cfg, message: 'Chat auto-removal retention periods saved.' });
  } catch (err) { next(err); }
});

// Item #32: Community Buttons Management (SUPER_ADMIN ONLY)
router.get('/settings/community-buttons', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const buttons = await AdminService.getCommunityButtons(false);
    res.json({ success: true, data: buttons });
  } catch (err) { next(err); }
});

router.put('/settings/community-buttons', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const buttons = await AdminService.updateCommunityButtons(req.user!.userId, req.body.buttons || req.body);
    res.json({ success: true, data: buttons, message: 'Community buttons saved.' });
  } catch (err) { next(err); }
});

// Item #29: Support AI Bot Knowledge Base CRUD (SUPER_ADMIN ONLY — Item #19)
router.get('/support/bot-knowledge', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const items = await AdminService.getBotKnowledge();
    res.json({ success: true, data: items });
  } catch (err) { next(err); }
});

router.post('/support/bot-knowledge', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const item = await AdminService.createBotKnowledge(req.user!.userId, req.body);
    res.status(201).json({ success: true, data: item, message: 'Bot knowledge entry added.' });
  } catch (err) { next(err); }
});

router.put('/support/bot-knowledge/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const item = await AdminService.updateBotKnowledge(req.params.id, req.body);
    res.json({ success: true, data: item, message: 'Bot knowledge entry updated.' });
  } catch (err) { next(err); }
});

router.delete('/support/bot-knowledge/:id', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    await AdminService.deleteBotKnowledge(req.params.id);
    res.json({ success: true, message: 'Bot knowledge entry deleted.' });
  } catch (err) { next(err); }
});

// Item #30: Customer Questions Section (questions only + username)
router.get('/support/customer-questions', requireRole(UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_AGENT), async (req, res, next) => {
  try {
    const items = await AdminService.getCustomerQuestions(req.query.search as string | undefined);
    res.json({ success: true, data: items });
  } catch (err) { next(err); }
});

// Auto $$ Collector Master Control (SUPER_ADMIN ONLY)
router.get('/auto-collector', requireRole(UserRole.SUPER_ADMIN), async (_req, res, next) => {
  try {
    const cfg = await AutomationService.getAutoCollectorConfig();
    res.json({ success: true, data: cfg });
  } catch (err) { next(err); }
});

router.put('/auto-collector', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const cfg = await AutomationService.updateAutoCollectorConfig(req.user!.userId, Boolean(req.body?.enabled));
    res.json({ success: true, data: cfg, message: cfg.enabled ? 'Auto $$ Collector enabled for all users.' : 'Auto $$ Collector disabled and hidden.' });
  } catch (err) { next(err); }
});

// Dynamic Post-N-Days Video Reward Reduction & Referral Recovery Tasks (SUPER_ADMIN ONLY)
router.get('/reward-decay-rules', requireRole(UserRole.SUPER_ADMIN), async (_req, res, next) => {
  try {
    const rules = await AutomationService.getDecayRules();
    res.json({ success: true, data: rules });
  } catch (err) { next(err); }
});

router.put('/reward-decay-rules', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const rules = await AutomationService.saveDecayRules(req.user!.userId, Array.isArray(req.body?.rules) ? req.body.rules : []);
    res.json({ success: true, data: rules, message: 'Reward reduction & referral task rules saved.' });
  } catch (err) { next(err); }
});

// Super Admin Delete User-Uploaded Screenshots (Deposits, Withdrawals, Support Chat, Direct Messages)
router.delete('/screenshots', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const type = String(req.body?.type || req.query?.type || '').trim();
    const id = String(req.body?.id || req.query?.id || '').trim();
    if (!type || !id) {
      return res.status(400).json({ success: false, message: 'Both type and id are required.' });
    }

    if (type === 'deposit') {
      const existing = await prisma.depositRequest.findUnique({ where: { id }, select: { id: true, userId: true, proofImageUrl: true } });
      if (!existing) return res.status(404).json({ success: false, message: 'Deposit request not found.' });
      await prisma.depositRequest.update({ where: { id }, data: { proofImageUrl: null } });
    } else if (type === 'withdrawal') {
      const existing = await prisma.withdrawalRequest.findUnique({ where: { id }, select: { id: true, userId: true, payoutProofUrl: true } });
      if (!existing) return res.status(404).json({ success: false, message: 'Withdrawal request not found.' });
      await prisma.withdrawalRequest.update({ where: { id }, data: { payoutProofUrl: null } });
    } else if (type === 'support_message') {
      const existing = await prisma.supportMessage.findUnique({ where: { id }, select: { id: true, attachmentUrl: true } });
      if (!existing) return res.status(404).json({ success: false, message: 'Support message not found.' });
      await prisma.supportMessage.update({ where: { id }, data: { attachmentUrl: null } });
    } else if (type === 'direct_message') {
      const existing = await prisma.adminDirectMessage.findUnique({ where: { id }, select: { id: true, attachmentUrl: true } });
      if (!existing) return res.status(404).json({ success: false, message: 'Direct message not found.' });
      await prisma.adminDirectMessage.update({ where: { id }, data: { attachmentUrl: null } });
    } else {
      return res.status(400).json({ success: false, message: 'Invalid screenshot type.' });
    }

    await prisma.auditLog.create({
      data: {
        userId: req.user!.userId,
        action: 'DELETE_USER_SCREENSHOT',
        resourceType: type,
        resourceId: id,
        details: JSON.stringify({ type, id }),
      },
    });

    res.json({ success: true, message: 'Screenshot permanently deleted.' });
  } catch (err) { next(err); }
});

// Item #5: Bulk Delete Screenshots (All Users OR Specific User — Deposit & Withdrawal proofs only)
router.post('/screenshots/bulk-delete', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const scope = req.body?.scope === 'USER' ? 'USER' : 'ALL';
    const userId = req.body?.userId ? String(req.body.userId) : undefined;
    const target = ['DEPOSIT', 'WITHDRAWAL', 'BOTH'].includes(String(req.body?.target || '').toUpperCase())
      ? (String(req.body.target).toUpperCase() as 'DEPOSIT' | 'WITHDRAWAL' | 'BOTH')
      : 'BOTH';
    const result = await AdminService.bulkDeleteScreenshots(req.user!.userId, { scope, userId, target });
    res.json({
      success: true,
      data: result,
      message: `Cleared ${result.depositsCleared} deposit screenshot(s) and ${result.withdrawalsCleared} withdrawal screenshot(s). Accounts & records untouched.`,
    });
  } catch (err) { next(err); }
});

// Super Admin: Delete All Deposit History (without affecting any user account, balance, or package)
router.delete('/deposits/history', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const userId = req.body?.userId || req.query?.userId ? String(req.body?.userId || req.query?.userId) : undefined;
    const result = await AdminService.deleteDepositHistory(req.user!.userId, userId);
    res.json({
      success: true,
      data: result,
      message: `Deleted ${result.deletedCount} deposit history record(s). User accounts, balances & packages are completely untouched.`,
    });
  } catch (err) { next(err); }
});

// Item #9: Promotional Popups (Up to 3) — Super Admin or permitted Admin CRUD
router.get('/promo-popups', requireSuperAdminOrPerm('promoPopups'), async (_req, res, next) => {
  try {
    const items = await AdminService.getPromoPopups(false);
    res.json({ success: true, data: items });
  } catch (err) { next(err); }
});

router.put('/promo-popups', requireSuperAdminOrPerm('promoPopups'), async (req, res, next) => {
  try {
    const items = await AdminService.savePromoPopups(req.user!.userId, req.body?.items || req.body || []);
    res.json({ success: true, data: items, message: 'Promotional popups saved!' });
  } catch (err) { next(err); }
});

// Dedicated W.D Payment Channels (Separate from Deposit Channels) — Super Admin or permitted Admin CRUD
router.get('/withdraw-channels', requireSuperAdminOrPerm('withdrawChannels'), async (_req, res, next) => {
  try {
    const channels = await AdminService.getWithdrawChannels(false);
    res.json({ success: true, data: channels });
  } catch (err) { next(err); }
});

router.put('/withdraw-channels', requireSuperAdminOrPerm('withdrawChannels'), async (req, res, next) => {
  try {
    const channels = await AdminService.saveWithdrawChannels(req.user!.userId, req.body?.channels || req.body || []);
    res.json({ success: true, data: channels, message: 'Withdrawal payment channels saved!' });
  } catch (err) { next(err); }
});

// Item #5: Super Admin Broadcast Direct Message to ALL Active Users
router.post('/messages/broadcast', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const result = await AdminService.broadcastDirectMessageToAllUsers(req.user!.userId, req.body);
    res.status(201).json({
      success: true,
      data: result,
      message: `Broadcast inbox message sent to ${result.sentCount} active user(s)!`,
    });
  } catch (err) { next(err); }
});

// Item #11: Per-Admin Granular Permissions (Super Admin assigns permissions to each Admin individually)
router.get('/admins/:id/permissions', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const perms = await AdminService.getAdminPermissions(req.params.id);
    res.json({ success: true, data: perms });
  } catch (err) { next(err); }
});

router.put('/admins/:id/permissions', requireRole(UserRole.SUPER_ADMIN), async (req, res, next) => {
  try {
    const perms = await AdminService.updateAdminPermissions(req.user!.userId, req.params.id, req.body?.permissions || req.body || {});
    res.json({ success: true, data: perms, message: 'Admin permissions updated!' });
  } catch (err) { next(err); }
});

export default router;
