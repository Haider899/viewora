import { Router } from 'express';
import { VideoController, claimRewardSchema, heartbeatSchema } from '../controllers/video.controller.js';
import { AutomationService } from '../services/automation.service.js';
import { authenticate } from '../middleware/auth.js';
import { validateRequest } from '../middleware/validate.js';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { JWTPayload } from '../types/index.js';

// Optional auth middleware for video catalog listing
const optionalAuth = (req: any, res: any, next: any) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    try {
      const token = authHeader.split(' ')[1];
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as JWTPayload;
      req.user = decoded;
    } catch {}
  }
  next();
};

const router = Router();

router.get('/', optionalAuth, VideoController.getVideos);
router.get('/daily-status', authenticate, VideoController.getDailyStatus);
router.post('/daily-claim', authenticate, VideoController.claimDailyReward);

// Auto $$ Collector (Member status & opt-in/opt-out)
router.get('/auto-collector/status', authenticate, async (req, res, next) => {
  try {
    const data = await AutomationService.getUserAutoCollectorStatus(req.user!.userId);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

router.put('/auto-collector', authenticate, async (req, res, next) => {
  try {
    const data = await AutomationService.setUserAutoCollector(req.user!.userId, Boolean(req.body?.enabled));
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

// Active Reward Reduction / Referral Recovery Task status for member
router.get('/reward-task-status', authenticate, async (req, res, next) => {
  try {
    const data = await AutomationService.evaluateUserRewardRule(req.user!.userId);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

// Active Package Downgrade Recovery Task status for member (Own code OR Auto-generated Task code)
router.get('/downgrade-task-status', authenticate, async (req, res, next) => {
  try {
    const data = await AutomationService.getDowngradeRecoveryTaskStatus(req.user!.userId);
    res.json({ success: true, data });
  } catch (err) { next(err); }
});

router.get('/:id', optionalAuth, VideoController.getVideo);
router.post('/:id/session', authenticate, VideoController.startSession);
router.post('/:id/heartbeat', authenticate, validateRequest(heartbeatSchema), VideoController.heartbeat);
router.post('/:id/claim-reward', authenticate, validateRequest(claimRewardSchema), VideoController.claimReward);

export default router;
