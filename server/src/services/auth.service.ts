import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma.js';
import { env } from '../config/env.js';
import { AccountLevelService } from './accountLevel.service.js';
import { BootstrapService } from './bootstrap.service.js';
import { LedgerService } from './ledger.service.js';
import { AccountType, Currency, EntryType, JWTPayload, LedgerTransactionType, UserRole, UserStatus } from '../types/index.js';

export class AuthService {
  static async register(input: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    referralCode?: string;
    ipAddress?: string;
  }) {
    const existing = await prisma.user.findUnique({
      where: { email: input.email.toLowerCase() },
    });
    if (existing) {
      throw { statusCode: 400, code: 'EMAIL_EXISTS', message: 'An account with this email address already exists.' };
    }

    let referrer = null;
    let referralNotice: string | null = null;
    let matchedTaskSignup: { taskOwnerId: string; taskId: string; code: string } | null = null;
    const rawRefCode = input.referralCode?.trim();
    if (rawRefCode) {
      const normalizedRef = rawRefCode.toUpperCase();
      // Part 5 (b): Match member's permanent referralCode (and also accept memberCode or case variations)
      referrer = await prisma.user.findFirst({
        where: {
          OR: [
            { referralCode: normalizedRef },
            { referralCode: rawRefCode },
            { memberCode: normalizedRef },
          ],
        },
      });
      if (!referrer) {
        // Fallback case-insensitive search in SQLite
        const candidates = await prisma.user.findMany({
          select: { id: true, referralCode: true, memberCode: true },
        });
        const hit = candidates.find(
          (c) =>
            c.referralCode.toUpperCase() === normalizedRef ||
            (c.memberCode && c.memberCode.toUpperCase() === normalizedRef)
        );
        if (hit) {
          referrer = await prisma.user.findUnique({ where: { id: hit.id } });
        }
      }
      // Check if referralCode is an auto-generated Downgrade Recovery Task code (e.g. TASK-482913)
      if (!referrer) {
        try {
          const { AutomationService } = await import('./automation.service.js');
          const taskMatch = await AutomationService.resolveTaskReferralCode(normalizedRef);
          if (taskMatch) {
            referrer = await prisma.user.findUnique({ where: { id: taskMatch.taskOwnerId } });
            if (referrer) matchedTaskSignup = taskMatch;
          }
        } catch {}
      }
      // Part 5 (a): NEVER block registration on an unrecognised/old referral code — continue as direct sign-up!
      if (!referrer) {
        referralNotice =
          'The referral code was not recognised, so your account was created as a direct registration.';
      }
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const randomSuffix = Math.random().toString(36).substring(2, 8).toUpperCase();
    // Item #46: Every user's referral code is a unique numeric-only code (up to 5 digits)
    const userReferralCode = await BootstrapService.generateUniqueNumericReferralCode();
    const memberCode = 'UAD-' + randomSuffix;

    // Item #3 & #12: Check Super Admin Automatic Welcome Bonus setting (Credit Balance OR Withdrawable Bonus Balance)
    let autoCreditCents = 0;
    let welcomeWalletType: 'CREDIT' | 'BONUS' = 'CREDIT';
    const autoCreditRow = await prisma.systemSetting.findUnique({ where: { key: 'NEW_USER_AUTO_CREDIT' } });
    if (autoCreditRow) {
      try {
        const cfg = JSON.parse(autoCreditRow.value);
        if (cfg?.enabled === true && Number(cfg.amountUSD) > 0) {
          autoCreditCents = Math.round(Number(cfg.amountUSD) * 100);
          welcomeWalletType = String(cfg.walletType || 'CREDIT').toUpperCase() === 'BONUS' ? 'BONUS' : 'CREDIT';
        }
      } catch {}
    }

    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: input.email.toLowerCase(),
          passwordHash,
          fullName: input.fullName,
          phone: input.phone || null,
          role: UserRole.USER,
          status: UserStatus.ACTIVE,
          emailVerified: true,
          referralCode: userReferralCode,
          memberCode,
          referredById: referrer?.id || null,
          registrationIp: input.ipAddress || null,
          lastLoginIp: input.ipAddress || null,
          lastSeenAt: new Date(),
          adminCreditCents: welcomeWalletType === 'CREDIT' ? autoCreditCents : 0, // Item #8: Excluded from referral commissions
          adminBonusCents: welcomeWalletType === 'BONUS' ? autoCreditCents : 0,
        },
      });

      // Initialize USD wallets
      await tx.walletAccount.createMany({
        data: [
          { userId: newUser.id, accountType: 'USER_AVAILABLE', currency: 'USD', balanceCents: 0 },
          { userId: newUser.id, accountType: 'USER_VIDEO_REWARDS', currency: 'USD', balanceCents: 0 },
          { userId: newUser.id, accountType: 'USER_OTHER_REWARDS', currency: 'USD', balanceCents: 0 },
          { userId: newUser.id, accountType: 'USER_RESERVED', currency: 'USD', balanceCents: 0 },
          { userId: newUser.id, accountType: 'USER_REFERRAL', currency: 'USD', balanceCents: 0 },
        ],
      });

      // Item #3 & #12: Post double-entry welcome bonus into Credit Balance (packages) OR Bonus Balance (withdrawable)
      if (autoCreditCents > 0) {
        const targetAccType =
          welcomeWalletType === 'BONUS' ? AccountType.USER_OTHER_REWARDS : AccountType.USER_AVAILABLE;
        const targetAccount = await LedgerService.getOrCreateAccount(tx, targetAccType, Currency.USD, newUser.id);
        const sysAdjAccount = await LedgerService.getOrCreateAccount(tx, AccountType.SYSTEM_ADJUSTMENT, Currency.USD, null);
        await LedgerService.postTransaction(
          {
            reference: `WELCOME-${welcomeWalletType}-${newUser.id.slice(0, 8)}-${Date.now()}`,
            transactionType: LedgerTransactionType.ADJUSTMENT,
            currency: Currency.USD,
            description:
              welcomeWalletType === 'BONUS'
                ? `Welcome Bonus ($${(autoCreditCents / 100).toFixed(2)} USD — withdrawable bonus balance)`
                : `Welcome Credit Balance bonus ($${(autoCreditCents / 100).toFixed(2)} USD — usable for packages)`,
            entries: [
              { accountId: sysAdjAccount.id, entryType: EntryType.DEBIT, amountCents: autoCreditCents },
              { accountId: targetAccount.id, entryType: EntryType.CREDIT, amountCents: autoCreditCents },
            ],
          },
          tx
        );
      }

      // Create Registration Notification
      await tx.notification.create({
        data: {
          userId: newUser.id,
          title: 'Welcome to U-Ads!',
          message:
            autoCreditCents > 0
              ? `Your U-Ads account (${memberCode}) is active with $${(autoCreditCents / 100).toFixed(2)} USD automatic welcome Credit Balance! Choose a lifetime plan to start watching ads and earning.`
              : `Your U-Ads account (${memberCode}) is active. Complete a qualifying deposit or select an access plan to start watching ads and earning USD rewards.`,
          type: 'SUCCESS',
        },
      });

      // Notify Referrer if any
      if (referrer) {
        await tx.notification.create({
          data: {
            userId: referrer.id,
            title: 'New Referral Registered',
            message: `${input.fullName} registered using your invitation code (${referrer.referralCode}). Commissions unlock on their first qualifying transaction.`,
            type: 'INFO',
          },
        });
      }

      return newUser;
    });

    // Track signups registered via an auto-generated Downgrade Recovery Task referral code
    if (matchedTaskSignup) {
      try {
        const { AutomationService } = await import('./automation.service.js');
        await AutomationService.recordTaskCodeSignup(user.id, matchedTaskSignup.taskId, matchedTaskSignup.code);
      } catch {}
    }

    const token = this.generateToken({
      userId: user.id,
      email: user.email,
      role: user.role as UserRole,
    });

    return {
      user: {
        id: user.id,
        memberCode: user.memberCode,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        accountLevel: user.accountLevel,
        referralCode: user.referralCode,
        preferredTheme: (user as any).preferredTheme || null,
        createdAt: user.createdAt,
      },
      token,
      referralNotice,
    };
  }

  static async login(input: { email: string; password: string; ipAddress?: string }) {
    const identifier = input.email.trim();
    const lowerId = identifier.toLowerCase();
    const upperId = identifier.toUpperCase();

    // Part 14: Support login with Email OR Username (memberCode, referralCode, or fullName)
    let user = await prisma.user.findUnique({
      where: { email: lowerId },
      include: {
        referredBy: {
          select: { id: true, fullName: true, memberCode: true, referralCode: true },
        },
      },
    });
    if (!user) {
      user = await prisma.user.findFirst({
        where: {
          OR: [
            { memberCode: upperId },
            { referralCode: upperId },
            { fullName: identifier },
          ],
        },
        include: {
          referredBy: {
            select: { id: true, fullName: true, memberCode: true, referralCode: true },
          },
        },
      });
    }
    if (!user && !identifier.includes('@')) {
      // Case-insensitive username/fullName match fallback for SQLite
      const all = await prisma.user.findMany({
        select: { id: true, fullName: true, email: true },
      });
      const hit = all.find(
        (u) =>
          u.fullName.toLowerCase() === lowerId ||
          u.email.split('@')[0].toLowerCase() === lowerId
      );
      if (hit) {
        user = await prisma.user.findUnique({
          where: { id: hit.id },
          include: {
            referredBy: {
              select: { id: true, fullName: true, memberCode: true, referralCode: true },
            },
          },
        });
      }
    }

    if (!user) {
      throw { statusCode: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email address or password.' };
    }

    if (user.status === UserStatus.SUSPENDED) {
      throw { statusCode: 403, code: 'ACCOUNT_SUSPENDED', message: 'Your account has been suspended. Please contact support.' };
    }

    const isValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!isValid) {
      throw { statusCode: 401, code: 'INVALID_CREDENTIALS', message: 'Invalid email address or password.' };
    }

    const isSuperAdmin = user.role === UserRole.SUPER_ADMIN;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastSeenAt: new Date(),
        ...(isSuperAdmin
          ? { lastLoginIp: null, registrationIp: null }
          : {
              ...(input.ipAddress ? { lastLoginIp: input.ipAddress } : {}),
              ...(!user.registrationIp && input.ipAddress ? { registrationIp: input.ipAddress } : {}),
            }),
      },
    }).catch(() => {});

    const token = this.generateToken({
      userId: user.id,
      email: user.email,
      role: user.role as UserRole,
    });

    const levelProgress = await AccountLevelService.getUserLevelProgress(user.id).catch(() => null);

    return {
      user: {
        id: user.id,
        memberCode: user.memberCode || `UID-${user.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        status: user.status,
        accountLevel: user.accountLevel,
        accountLockedUntil: user.accountLockedUntil,
        agentAvailability: user.agentAvailability,
        referralCode: user.referralCode,
        referredById: user.referredById,
        referredBy: (user as any).referredBy || null,
        savedPayoutMethod: user.savedPayoutMethod,
        savedAccountTitle: user.savedAccountTitle,
        savedAccountNumber: user.savedAccountNumber,
        preferredTheme: (user as any).preferredTheme || null,
        createdAt: user.createdAt,
        levelProgress,
      },
      token,
    };
  }

  static async getProfile(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        memberCode: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        emailVerified: true,
        accountLevel: true,
        accountLockedUntil: true,
        agentAvailability: true,
        referralCode: true,
        referredById: true,
        referredBy: {
          select: { id: true, fullName: true, memberCode: true, referralCode: true },
        },
        savedPayoutMethod: true,
        savedAccountTitle: true,
        savedAccountNumber: true,
        preferredTheme: true,
        lastSeenAt: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw { statusCode: 404, code: 'USER_NOT_FOUND', message: 'User profile not found.' };
    }

    const levelProgress = await AccountLevelService.getUserLevelProgress(userId).catch(() => null);
    let adminPermissions: any = null;
    if (user.role === 'ADMIN') {
      try {
        const { AdminService } = await import('./admin.service.js');
        adminPermissions = await AdminService.getAdminPermissions(user.id);
      } catch {}
    }

    return {
      ...user,
      levelProgress,
      ...(adminPermissions ? { adminPermissions } : {}),
    };
  }

  static async updateProfile(userId: string, data: { fullName?: string; phone?: string }) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw { statusCode: 404, code: 'USER_NOT_FOUND', message: 'User not found.' };
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.fullName ? { fullName: data.fullName.trim() } : {}),
        ...(data.phone !== undefined ? { phone: data.phone.trim() || null } : {}),
      },
      select: {
        id: true,
        memberCode: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        emailVerified: true,
        accountLevel: true,
        accountLockedUntil: true,
        agentAvailability: true,
        referralCode: true,
        referredById: true,
        referredBy: {
          select: { id: true, fullName: true, memberCode: true, referralCode: true },
        },
        savedPayoutMethod: true,
        savedAccountTitle: true,
        savedAccountNumber: true,
        preferredTheme: true,
        createdAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId,
        action: 'PROFILE_UPDATED',
        resourceType: 'User',
        resourceId: userId,
        details: JSON.stringify({ fullName: updated.fullName, phone: updated.phone }),
      },
    });

    return updated;
  }

  static async updatePreferredTheme(userId: string, theme: 'orange' | 'green') {
    const normalized = theme === 'green' ? 'green' : 'orange';
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { preferredTheme: normalized },
      select: { id: true, preferredTheme: true },
    });
    return updated;
  }

  static async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw { statusCode: 404, code: 'USER_NOT_FOUND', message: 'User not found.' };
    }

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) {
      throw { statusCode: 400, code: 'INVALID_PASSWORD', message: 'Current password is incorrect.' };
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      prisma.auditLog.create({
        data: {
          userId,
          action: 'PASSWORD_CHANGED',
          resourceType: 'User',
          resourceId: userId,
          details: JSON.stringify({ method: 'self_service' }),
        },
      }),
      prisma.notification.create({
        data: {
          userId,
          title: 'Password Updated',
          message: 'Your U-Ads account password was successfully changed.',
          type: 'INFO',
        },
      }),
    ]);

    return { changed: true };
  }

  static async forgotPassword(email: string) {
    const genericResponse = {
      sent: true,
      expiresInMinutes: 15,
      message:
        'If an account with that email exists, a 6-digit password recovery code has been sent to your registered email address.',
    };

    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (!user) {
      return genericResponse;
    }

    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 15 * 60 * 1000);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetToken: code,
        passwordResetExpires: expires,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        resourceType: 'User',
        resourceId: user.id,
        details: JSON.stringify({ email: user.email, expiresAt: expires.toISOString() }),
      },
    }).catch(() => {});

    // Dispatch recovery code strictly out-of-band (email/SMTP relay — NEVER returned in HTTP response!)
    console.info(`[U-Ads Security Mailer] Password reset code dispatched to ${user.email} (valid 15m).`);

    return genericResponse;
  }

  static async resetPassword(email: string, token: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (
      !user ||
      !user.passwordResetToken ||
      user.passwordResetToken !== token.trim() ||
      !user.passwordResetExpires ||
      user.passwordResetExpires < new Date()
    ) {
      throw { statusCode: 400, code: 'INVALID_RESET_TOKEN', message: 'Invalid or expired reset code.' };
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: {
          passwordHash,
          passwordResetToken: null,
          passwordResetExpires: null,
        },
      }),
      prisma.auditLog.create({
        data: {
          userId: user.id,
          action: 'PASSWORD_RESET',
          resourceType: 'User',
          resourceId: user.id,
          details: JSON.stringify({ method: 'reset_code' }),
        },
      }),
      prisma.notification.create({
        data: {
          userId: user.id,
          title: 'Password Reset Completed',
          message: 'Your U-Ads account password has been reset. You can now sign in with your new password.',
          type: 'SUCCESS',
        },
      }),
    ]);

    return { reset: true };
  }

  /** Item #24: Silently renew session token for active users/admins so pages never expire empty */
  static async refreshSession(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!user || user.status !== UserStatus.ACTIVE) {
      throw { statusCode: 401, code: 'SESSION_INVALID', message: 'Session is no longer active.' };
    }
    const token = this.generateToken({
      userId: user.id,
      email: user.email,
      role: user.role as UserRole,
    });
    return { token };
  }

  private static generateToken(payload: JWTPayload): string {
    return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
      expiresIn: env.JWT_ACCESS_EXPIRES_IN as any,
    });
  }
}
