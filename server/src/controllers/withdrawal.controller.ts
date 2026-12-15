import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { WithdrawalService } from '../services/withdrawal.service.js';

export const withdrawalRequestSchema = z.object({
  amountCents: z.number().int().positive(),
  currency: z.string().optional(),
  payoutMethod: z.string().trim().min(2),
  country: z.string().optional(),
  bankName: z.string().optional(),
  accountTitle: z.string().trim().min(2, 'Account holder name is required.'),
  accountNumber: z.string().trim().min(4, 'Account number or wallet address is required.'),
  sourceWallet: z.enum(['USER_AVAILABLE', 'USER_VIDEO_REWARDS', 'USER_REFERRAL', 'USER_OTHER_REWARDS', 'COMBINED_EARNINGS']).optional(),
});

export class WithdrawalController {
  static async getLimits(req: Request, res: Response, next: NextFunction) {
    try {
      const limits = await WithdrawalService.getWithdrawalLimits();
      res.json({ success: true, data: limits });
    } catch (err) {
      next(err);
    }
  }
  static async requestWithdrawal(req: Request, res: Response, next: NextFunction) {
    try {
      const withdrawal = await WithdrawalService.requestWithdrawal(req.user!.userId, req.body);
      res.status(201).json({
        success: true,
        data: withdrawal,
        message: 'Withdrawal request created. Funds reserved pending verification.',
      });
    } catch (err) {
      next(err);
    }
  }

  static async getMyWithdrawals(req: Request, res: Response, next: NextFunction) {
    try {
      const withdrawals = await WithdrawalService.getUserWithdrawals(req.user!.userId);
      res.json({
        success: true,
        data: withdrawals,
      });
    } catch (err) {
      next(err);
    }
  }
}
