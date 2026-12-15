import prisma from '../lib/prisma.js';
import { LedgerService } from './ledger.service.js';
import { NotificationService } from './notification.service.js';
import { AccountType, Currency, EntryType, LedgerTransactionType, WithdrawalStatus } from '../types/index.js';

export class WithdrawalService {
  /** Super Admin configurable minimum & maximum withdrawal limits (USD cents) */
  static async getWithdrawalLimits() {
    const [minSetting, maxSetting] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: 'MIN_WITHDRAWAL_USD_CENTS' } }),
      prisma.systemSetting.findUnique({ where: { key: 'MAX_WITHDRAWAL_USD_CENTS' } }),
    ]);
    const parsedMin = minSetting ? parseInt(minSetting.value, 10) : NaN;
    const parsedMax = maxSetting ? parseInt(maxSetting.value, 10) : NaN;
    const minWithdrawalCents = Number.isFinite(parsedMin) && parsedMin >= 0 ? parsedMin : 1000;
    const maxWithdrawalCents = Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : 0; // 0 = no maximum cap
    return {
      minWithdrawalCents,
      minWithdrawalUSD: Number((minWithdrawalCents / 100).toFixed(2)),
      maxWithdrawalCents,
      maxWithdrawalUSD: Number((maxWithdrawalCents / 100).toFixed(2)),
    };
  }

  static async updateWithdrawalLimits(
    adminId: string,
    input: { minWithdrawalUSD?: number; maxWithdrawalUSD?: number }
  ) {
    const current = await this.getWithdrawalLimits();
    const minCents =
      input.minWithdrawalUSD !== undefined && Number.isFinite(Number(input.minWithdrawalUSD))
        ? Math.max(0, Math.round(Number(input.minWithdrawalUSD) * 100))
        : current.minWithdrawalCents;
    const maxCents =
      input.maxWithdrawalUSD !== undefined && Number.isFinite(Number(input.maxWithdrawalUSD))
        ? Math.max(0, Math.round(Number(input.maxWithdrawalUSD) * 100))
        : current.maxWithdrawalCents;

    if (maxCents > 0 && maxCents < minCents) {
      throw {
        statusCode: 400,
        code: 'INVALID_LIMITS',
        message: 'Maximum withdrawal limit must be greater than or equal to the minimum withdrawal limit (or 0 for unlimited).',
      };
    }

    await Promise.all([
      prisma.systemSetting.upsert({
        where: { key: 'MIN_WITHDRAWAL_USD_CENTS' },
        update: { value: String(minCents), updatedAt: new Date() },
        create: {
          key: 'MIN_WITHDRAWAL_USD_CENTS',
          value: String(minCents),
          description: 'Minimum withdrawal threshold in USD cents (controlled by Super Admin)',
        },
      }),
      prisma.systemSetting.upsert({
        where: { key: 'MAX_WITHDRAWAL_USD_CENTS' },
        update: { value: String(maxCents), updatedAt: new Date() },
        create: {
          key: 'MAX_WITHDRAWAL_USD_CENTS',
          value: String(maxCents),
          description: 'Maximum withdrawal limit per request in USD cents (0 = unlimited)',
        },
      }),
    ]);

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: 'UPDATE_WITHDRAWAL_LIMITS',
        resourceType: 'SystemSetting',
        resourceId: 'WITHDRAWAL_LIMITS',
        details: JSON.stringify({
          minWithdrawalUSD: minCents / 100,
          maxWithdrawalUSD: maxCents / 100,
        }),
      },
    }).catch(() => {});

    return {
      minWithdrawalCents: minCents,
      minWithdrawalUSD: Number((minCents / 100).toFixed(2)),
      maxWithdrawalCents: maxCents,
      maxWithdrawalUSD: Number((maxCents / 100).toFixed(2)),
    };
  }

  /** Item #4: Strict payout destination format validation per withdrawal method */
  static validatePayoutDestination(data: {
    payoutMethod: string;
    accountNumber: string;
    country?: string;
    bankName?: string;
  }) {
    const method = (data.payoutMethod || '').toUpperCase();
    const dest = (data.accountNumber || '').trim();
    if (!dest || dest.length < 4) {
      throw { statusCode: 400, code: 'INVALID_ADDRESS', message: 'Payout wallet address or account number is required (minimum 4 characters).' };
    }
    if (method === 'CRYPTO_USDT') {
      // Valid TRON TRC-20 address: starts with T, exactly 34 Base58 characters
      if (!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(dest)) {
        throw {
          statusCode: 400,
          code: 'INVALID_USDT_ADDRESS',
          message:
            'Invalid USDT (TRC-20) wallet address. A valid TRC-20 address must start with "T" and be exactly 34 alphanumeric characters (Base58).',
        };
      }
    } else if (method === 'BINANCE') {
      const isUid = /^\d{6,15}$/.test(dest);
      const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dest);
      if (!isUid && !isEmail) {
        throw {
          statusCode: 400,
          code: 'INVALID_BINANCE_ID',
          message: 'Invalid Binance Pay ID. Enter a valid 6–15 digit Binance UID or registered Binance email address.',
        };
      }
    } else if (method === 'LOCAL_BANK') {
      if (!data.country?.trim() || !data.bankName?.trim()) {
        throw {
          statusCode: 400,
          code: 'BANK_DETAILS_REQUIRED',
          message: 'Please select your Country and enter your Bank Name for local bank withdrawals.',
        };
      }
      if (!/^[A-Za-z0-9\s-]{8,40}$/.test(dest)) {
        throw {
          statusCode: 400,
          code: 'INVALID_IBAN',
          message: 'Invalid IBAN / Bank Account number. It must be 8–40 letters or digits.',
        };
      }
    } else if (method === 'USD_BANK_WIRE') {
      if (!/^[A-Za-z0-9\s-/:()]{8,80}$/.test(dest)) {
        throw {
          statusCode: 400,
          code: 'INVALID_BANK_ACCOUNT',
          message: 'Invalid USD Bank Wire account / IBAN / SWIFT details (minimum 8 characters required).',
        };
      }
    }
  }

  /**
   * Item #1: Unified "My Earnings" withdrawable balance!
   * All earned balances (Video Ad Rewards + Referral Commissions + Bonus Rewards) pool into ONE withdrawable total.
   * The $10 minimum applies ONCE to the total, with no wallet splitting traps!
   * Paid-in deposits / Credit Balance (USER_AVAILABLE) are NEVER withdrawable.
   */
  static async requestWithdrawal(userId: string, data: {
    amountCents: number;
    currency?: string;
    payoutMethod: string;
    country?: string;
    bankName?: string;
    accountTitle: string;
    accountNumber: string;
    sourceWallet?: 'USER_AVAILABLE' | 'USER_VIDEO_REWARDS' | 'USER_REFERRAL' | 'USER_OTHER_REWARDS' | 'COMBINED_EARNINGS';
  }) {
    const cur = Currency.USD;
    const { minWithdrawalCents: minCents, maxWithdrawalCents: maxCents } = await this.getWithdrawalLimits();

    if (minCents > 0 && data.amountCents < minCents) {
      throw {
        statusCode: 400,
        code: 'BELOW_MINIMUM',
        message: `Minimum withdrawal amount is $${(minCents / 100).toFixed(2)} USD.`,
      };
    }

    if (maxCents > 0 && data.amountCents > maxCents) {
      throw {
        statusCode: 400,
        code: 'ABOVE_MAXIMUM',
        message: `Maximum withdrawal amount per request is $${(maxCents / 100).toFixed(2)} USD.`,
      };
    }

    // Rule 3 & Part 3 #3: Deposited / subscription money (USER_AVAILABLE) is NEVER withdrawable!
    if (data.sourceWallet === 'USER_AVAILABLE') {
      throw {
        statusCode: 400,
        code: 'DEPOSIT_NOT_WITHDRAWABLE',
        message:
          'Subscription deposits cannot be withdrawn. Only earned money (Video Ad Rewards, Referral Commissions, and Bonuses) can be withdrawn.',
      };
    }

    // Item #4: Strict address / account format validation
    this.validatePayoutDestination(data);

    const created = await prisma.$transaction(async (tx) => {
      const [videoAccount, refAccount, bonusAccount, reservedAccount] = await Promise.all([
        LedgerService.getOrCreateAccount(tx, AccountType.USER_VIDEO_REWARDS, cur, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.USER_REFERRAL, cur, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.USER_OTHER_REWARDS, cur, userId),
        LedgerService.getOrCreateAccount(tx, AccountType.USER_RESERVED, cur, userId),
      ]);

      const totalEarningsCents =
        Math.max(0, videoAccount.balanceCents) +
        Math.max(0, refAccount.balanceCents) +
        Math.max(0, bonusAccount.balanceCents);

      if (totalEarningsCents < data.amountCents) {
        throw {
          statusCode: 400,
          code: 'INSUFFICIENT_FUNDS',
          message: `Insufficient My Earnings balance. Required: $${(data.amountCents / 100).toFixed(2)} USD, Available: $${(totalEarningsCents / 100).toFixed(2)} USD.`,
        };
      }

      // Draw cleanly across all 3 earnings ledgers so total pooled My Earnings is 100% withdrawable
      const orderedAccounts = [videoAccount, refAccount, bonusAccount];
      let remaining = data.amountCents;
      const debitEntries: Array<{ accountId: string; entryType: EntryType; amountCents: number }> = [];
      let primaryUsedType: string = 'COMBINED_EARNINGS';
      const usedTypes: string[] = [];

      for (const acc of orderedAccounts) {
        if (remaining <= 0) break;
        const avail = Math.max(0, acc.balanceCents);
        if (avail <= 0) continue;
        const take = Math.min(remaining, avail);
        debitEntries.push({ accountId: acc.id, entryType: EntryType.DEBIT, amountCents: take });
        usedTypes.push(acc.accountType);
        remaining -= take;
      }
      if (usedTypes.length === 1) {
        primaryUsedType = usedTypes[0];
      }

      const holdRef = `WDR-HOLD-${userId.slice(0, 8)}-${Date.now()}`;
      const holdLedgerTx = await LedgerService.postTransaction(
        {
          reference: holdRef,
          transactionType: LedgerTransactionType.WITHDRAWAL_HOLD,
          currency: cur,
          description: `Withdrawal hold from My Earnings: $${(data.amountCents / 100).toFixed(2)} USD via ${data.payoutMethod}`,
          entries: [
            ...debitEntries,
            {
              accountId: reservedAccount.id,
              entryType: EntryType.CREDIT,
              amountCents: data.amountCents,
            },
          ],
        },
        tx
      );

      // Save member's payout details so they never have to retype on future withdrawals
      await tx.user.update({
        where: { id: userId },
        data: {
          savedPayoutMethod: data.payoutMethod,
          savedCountry: data.country?.trim() || null,
          savedBankName: data.bankName?.trim() || null,
          savedAccountTitle: data.accountTitle.trim(),
          savedAccountNumber: data.accountNumber.trim(),
        },
      });

      return await tx.withdrawalRequest.create({
        data: {
          userId,
          amountCents: data.amountCents,
          currency: cur,
          payoutMethod: data.payoutMethod,
          sourceWallet: primaryUsedType,
          country: data.country?.trim() || null,
          bankName: data.bankName?.trim() || null,
          accountTitle: data.accountTitle.trim(),
          accountNumber: data.accountNumber.trim(),
          status: WithdrawalStatus.PENDING,
          holdLedgerTxId: holdLedgerTx.id,
        },
      });
    });

    await NotificationService.send({
      userId,
      eventKey: 'withdrawalLifecycle',
      title: 'Withdrawal Request Submitted',
      message: `Your payout request of $${(data.amountCents / 100).toFixed(2)} USD is Pending and securely reserved on hold.`,
      type: 'INFO',
    });

    return created;
  }

  static async getUserWithdrawals(userId: string) {
    return await prisma.withdrawalRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async getWithdrawalsForReview(status?: string) {
    return await prisma.withdrawalRequest.findMany({
      where: status && status !== 'ALL' ? { status } : {},
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, memberCode: true, email: true, fullName: true, status: true } },
      },
    });
  }

  /**
   * Full Withdrawal Lifecycle:
   * PENDING -> UNDER_REVIEW -> APPROVED -> PROCESSING -> PAID / COMPLETED
   * Or REJECT / FAILED -> releases reserved hold back to USER_AVAILABLE
   */
  static async reviewWithdrawal(
    adminId: string,
    withdrawalId: string,
    action: 'UNDER_REVIEW' | 'APPROVE' | 'PROCESSING' | 'PAID' | 'COMPLETE' | 'REJECT' | 'FAILED',
    payload?: { payoutRef?: string; payoutProofUrl?: string; rejectionReason?: string }
  ) {
    const withdrawal = await prisma.withdrawalRequest.findUnique({
      where: { id: withdrawalId },
    });

    if (!withdrawal) {
      throw { statusCode: 404, code: 'NOT_FOUND', message: 'Withdrawal request not found.' };
    }

    // Issue #5: Once a withdrawal decision is finalized (COMPLETED, PAID, REJECTED, FAILED, CANCELLED), lock it permanently!
    const finalizedStatuses = [
      WithdrawalStatus.COMPLETED,
      WithdrawalStatus.PAID,
      WithdrawalStatus.REJECTED,
      WithdrawalStatus.FAILED,
      WithdrawalStatus.CANCELLED,
    ];
    if (finalizedStatuses.includes(withdrawal.status as WithdrawalStatus)) {
      throw {
        statusCode: 400,
        code: 'ALREADY_FINALIZED',
        message: `This withdrawal decision is finalized (${withdrawal.status}) and locked. Historical decisions cannot be modified.`,
      };
    }

    const cur = Currency.USD;

    if (action === 'REJECT' || action === 'FAILED') {
      const reason = payload?.rejectionReason?.trim() || (action === 'FAILED' ? 'External payout transfer failed' : '');
      if (!reason || reason.length < 3) {
        throw { statusCode: 400, code: 'REASON_REQUIRED', message: 'A clear reason is required.' };
      }

      if (withdrawal.status === WithdrawalStatus.COMPLETED || withdrawal.status === WithdrawalStatus.PAID) {
        throw { statusCode: 400, code: 'ALREADY_COMPLETED', message: 'Cannot reject or fail an already settled payout.' };
      }
      if (withdrawal.status === WithdrawalStatus.REJECTED || withdrawal.status === WithdrawalStatus.FAILED) {
        throw { statusCode: 400, code: 'ALREADY_FINALIZED', message: `Withdrawal is already marked ${withdrawal.status}.` };
      }

      const targetStatus = action === 'FAILED' ? WithdrawalStatus.FAILED : WithdrawalStatus.REJECTED;

      const updated = await prisma.$transaction(async (tx) => {
        // Release reserved funds back to the ORIGINAL earned source wallet (never trap earnings in non-withdrawable deposit account!)
        const returnWalletType = (
          ['USER_VIDEO_REWARDS', 'USER_REFERRAL', 'USER_OTHER_REWARDS'].includes((withdrawal as any).sourceWallet)
            ? (withdrawal as any).sourceWallet
            : AccountType.USER_VIDEO_REWARDS
        ) as AccountType;
        const returnAccount = await LedgerService.getOrCreateAccount(tx, returnWalletType, cur, withdrawal.userId);
        const reservedAccount = await LedgerService.getOrCreateAccount(tx, AccountType.USER_RESERVED, cur, withdrawal.userId);

        const releaseRef = `WDR-REL-${withdrawal.id.slice(0, 8)}-${Date.now()}`;
        await LedgerService.postTransaction(
          {
            reference: releaseRef,
            transactionType: LedgerTransactionType.WITHDRAWAL_RELEASE,
            currency: cur,
            description: `Release hold (${targetStatus}): $${(withdrawal.amountCents / 100).toFixed(2)} USD — ${reason}`,
            postedById: adminId,
            entries: [
              {
                accountId: reservedAccount.id,
                entryType: EntryType.DEBIT,
                amountCents: withdrawal.amountCents,
              },
              {
                accountId: returnAccount.id,
                entryType: EntryType.CREDIT,
                amountCents: withdrawal.amountCents,
              },
            ],
          },
          tx
        );

        const row = await tx.withdrawalRequest.update({
          where: { id: withdrawalId },
          data: {
            status: targetStatus,
            rejectionReason: reason,
            reviewedById: adminId,
            reviewedAt: new Date(),
          },
        });

        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: `WITHDRAWAL_${targetStatus}`,
            resourceType: 'WithdrawalRequest',
            resourceId: withdrawalId,
            details: JSON.stringify({
              userId: withdrawal.userId,
              amountCents: withdrawal.amountCents,
              currency: 'USD',
              payoutMethod: withdrawal.payoutMethod,
              reason,
            }),
          },
        });

        return row;
      });

      await NotificationService.send({
        userId: withdrawal.userId,
        eventKey: 'withdrawalLifecycle',
        title: `Withdrawal ${targetStatus === 'FAILED' ? 'Failed' : 'Rejected'} & Funds Released`,
        message: `Your $${(withdrawal.amountCents / 100).toFixed(2)} USD withdrawal was marked ${targetStatus}. Reason: ${reason}. Reserved funds have been returned to your earned wallet.`,
        type: 'DANGER',
      });

      return updated;
    }

    if (action === 'UNDER_REVIEW' || action === 'APPROVE' || action === 'PROCESSING') {
      const nextStatus =
        action === 'UNDER_REVIEW'
          ? WithdrawalStatus.UNDER_REVIEW
          : action === 'PROCESSING'
          ? WithdrawalStatus.PROCESSING
          : WithdrawalStatus.APPROVED;

      const updated = await prisma.withdrawalRequest.update({
        where: { id: withdrawalId },
        data: {
          status: nextStatus,
          reviewedById: adminId,
          reviewedAt: new Date(),
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: adminId,
          action: `WITHDRAWAL_${nextStatus}`,
          resourceType: 'WithdrawalRequest',
          resourceId: withdrawalId,
          details: JSON.stringify({
            userId: withdrawal.userId,
            amountCents: withdrawal.amountCents,
            currency: 'USD',
            payoutMethod: withdrawal.payoutMethod,
          }),
        },
      });

      await NotificationService.send({
        userId: withdrawal.userId,
        eventKey: 'withdrawalLifecycle',
        title: `Withdrawal Status: ${nextStatus.replace('_', ' ')}`,
        message: `Your $${(withdrawal.amountCents / 100).toFixed(2)} USD withdrawal request is now ${nextStatus.replace('_', ' ')}.`,
        type: 'INFO',
      });

      return updated;
    }

    if (action === 'COMPLETE' || action === 'PAID') {
      if (withdrawal.status === WithdrawalStatus.COMPLETED || withdrawal.status === WithdrawalStatus.PAID) {
        throw { statusCode: 400, code: 'ALREADY_COMPLETED', message: 'Payout has already been settled.' };
      }

      // Payout reference & screenshot are OPTIONAL; if a reference IS provided, enforce uniqueness!
      const rawRef = payload?.payoutRef ? payload.payoutRef.trim() : '';
      const payoutRef = rawRef.length > 0 ? rawRef : null;

      if (payoutRef) {
        // Item #8: Strictly block reusing the same external payout reference across two different withdrawals!
        const duplicatePayout = await prisma.withdrawalRequest.findFirst({
          where: {
            payoutRef,
            id: { not: withdrawalId },
          },
          select: { id: true, status: true },
        });
        if (duplicatePayout) {
          throw {
            statusCode: 400,
            code: 'DUPLICATE_PAYOUT_REF',
            message: 'This external payout reference has already been used on another withdrawal. Each payout reference must be unique.',
          };
        }
      }

      const updated = await prisma.$transaction(async (tx) => {
        const reservedAccount = await LedgerService.getOrCreateAccount(tx, AccountType.USER_RESERVED, cur, withdrawal.userId);
        const sysCashAccount = await LedgerService.getOrCreateAccount(tx, AccountType.SYSTEM_CASH_CRYPTO, cur, null);

        const settleRef = `WDR-SET-${withdrawal.id.slice(0, 8)}-${Date.now()}`;
        const settleLedgerTx = await LedgerService.postTransaction(
          {
            reference: settleRef,
            transactionType: LedgerTransactionType.WITHDRAWAL_SETTLE,
            currency: cur,
            description: payoutRef
              ? `Settled USD withdrawal payout: $${(withdrawal.amountCents / 100).toFixed(2)} USD (Ref: ${payoutRef})`
              : `Settled USD withdrawal payout: $${(withdrawal.amountCents / 100).toFixed(2)} USD`,
            postedById: adminId,
            entries: [
              {
                accountId: reservedAccount.id,
                entryType: EntryType.DEBIT,
                amountCents: withdrawal.amountCents,
              },
              {
                accountId: sysCashAccount.id,
                entryType: EntryType.CREDIT,
                amountCents: withdrawal.amountCents,
              },
            ],
          },
          tx
        );

        const row = await tx.withdrawalRequest.update({
          where: { id: withdrawalId },
          data: {
            status: WithdrawalStatus.COMPLETED,
            payoutRef,
            payoutProofUrl: payload?.payoutProofUrl?.trim() || null,
            settleLedgerTxId: settleLedgerTx.id,
            completedAt: new Date(),
            reviewedById: adminId,
            reviewedAt: new Date(),
          },
        });

        await tx.auditLog.create({
          data: {
            userId: adminId,
            action: 'WITHDRAWAL_COMPLETED',
            resourceType: 'WithdrawalRequest',
            resourceId: withdrawalId,
            details: JSON.stringify({
              userId: withdrawal.userId,
              amountCents: withdrawal.amountCents,
              currency: 'USD',
              payoutRef: payoutRef || 'N/A',
              accountTitle: withdrawal.accountTitle,
              accountNumber: withdrawal.accountNumber,
              payoutMethod: withdrawal.payoutMethod,
            }),
          },
        });

        return row;
      });

      await NotificationService.send({
        userId: withdrawal.userId,
        eventKey: 'withdrawalLifecycle',
        title: 'Withdrawal Paid & Completed!',
        message: payoutRef
          ? `Your payout of $${(withdrawal.amountCents / 100).toFixed(2)} USD has been completed. External Proof Ref: ${payoutRef}`
          : `Your payout of $${(withdrawal.amountCents / 100).toFixed(2)} USD has been completed.`,
        type: 'SUCCESS',
      });

      return updated;
    }

    throw { statusCode: 400, code: 'INVALID_ACTION', message: `Unknown action: ${action}` };
  }
}
