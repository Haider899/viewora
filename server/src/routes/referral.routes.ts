import { Router } from 'express';
import { ReferralController } from '../controllers/referral.controller.js';
import { ReferralService } from '../services/referral.service.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.get('/summary', authenticate, ReferralController.getSummary);
router.get('/rank-progress', authenticate, ReferralController.getRankProgress);
router.post('/transfer-to-account', authenticate, ReferralController.transferToMainBalance);
router.post('/milestones/:rankKey/claim', authenticate, async (req, res, next) => {
  try {
    const data = await ReferralService.claimMilestoneBonus(req.user!.userId, req.params.rankKey);
    res.json({
      success: true,
      data,
      message: `+$${data.rewardUSD.toFixed(2)} USD target bonus claimed!`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
