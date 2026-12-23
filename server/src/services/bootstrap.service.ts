import prisma from '../lib/prisma.js';
import { AccountLevelService } from './accountLevel.service.js';
import { CompanyDocumentService } from './companyDocument.service.js';

export const DEFAULT_NEW_USER_AUTO_CREDIT = {
  enabled: false,
  amountUSD: 0,
};

export const DEFAULT_CHAT_RETENTION = {
  memberRetentionHours: 24,
  adminRetentionDays: 7,
};

export const DEFAULT_COMMUNITY_BUTTONS = [
  { id: 'whatsapp', name: 'WhatsApp Channel', url: '', icon: 'whatsapp', enabled: false },
  { id: 'telegram', name: 'Telegram Group', url: '', icon: 'telegram', enabled: false },
  { id: 'facebook', name: 'Facebook Group', url: '', icon: 'facebook', enabled: false },
  { id: 'youtube', name: 'YouTube Channel', url: '', icon: 'youtube', enabled: false },
  { id: 'instagram', name: 'Instagram Page', url: '', icon: 'instagram', enabled: false },
];

export const CANONICAL_RANKS = [
  { key: 'NEW', name: 'New Member', minQualified: 0, maxQualified: 0, milestoneAt: 0, milestoneRewardUSD: 0 },
  { key: 'GOLD', name: 'Gold', minQualified: 1, maxQualified: 5, milestoneAt: 5, milestoneRewardUSD: 20 },
  { key: 'PLATINUM', name: 'Platinum', minQualified: 6, maxQualified: 10, milestoneAt: 10, milestoneRewardUSD: 100 },
  { key: 'DIAMOND', name: 'Diamond', minQualified: 11, maxQualified: 100, milestoneAt: 100, milestoneRewardUSD: 500 },
  { key: 'RANK_4', name: 'Rank 4', minQualified: 101, maxQualified: 500, milestoneAt: 500, milestoneRewardUSD: 1000 },
  { key: 'RANK_5', name: 'Rank 5', minQualified: 501, maxQualified: 10000, milestoneAt: 1000, milestoneRewardUSD: 2500 },
];

export const DEFAULT_REFERRAL_CONFIG = {
  minQualifyingUSD: 20,
  maxCommissionReferrals: 0, // 0 = unlimited; Admin can cap e.g. 2 or 3 referrals that earn commission
  firstTransactionEnabled: true, // Independent switch for One-Time First-Transaction Commission
  dailyCommissionEnabled: true,  // Independent switch for Daily 24h Ad-Earnings Commission
  depthCommissionEnabled: false, // Round 7 Part 1: When ON, First-Transaction uses Depth Table (L1/L2/L3...); when OFF, uses Position Table
  depthLevels: 3,                // Number of depth levels paid on first deposit/package (1..5)
  depthRates: [20, 5, 2],        // % per depth level [Level 1 Direct, Level 2 Upline, Level 3 Upline]; 0 disables that level
  dailyDirectRatePercent: null as number | null, // Optional flat % for direct sponsor's daily ad earnings (null = use position table, 0 = OFF)
  purchaseTierCommissions: {
    first: { enabled: true, ratePercent: 10 as number | null },    // 1st package purchase — pays its own set % (Item #1)
    second: { enabled: false, ratePercent: 5 },                    // 2nd package purchase — direct sponsor only
    third: { enabled: false, ratePercent: 3 },                     // 3rd package purchase — direct sponsor only
  },
  commissionRates: {
    pos1: 5,
    pos2: 7,
    pos3: 10,
    pos4: 12,
    pos5: 15,
    range6to10: 15,
    range11to100: 15,
    range101to500: 15,
    range501Plus: 15,
  },
  ranks: CANONICAL_RANKS,
};

export const DEFAULT_BONUS_SETTINGS = {
  accountLevelBonus: {
    enabled: false, // Part 13: Switched OFF by default so it cannot pay out by accident outside the ad-share business model
    eligibility: 'Optional legacy level bonus (disabled by default; platform earnings come from ads & referral commissions)',
    rewardPoolUSD: 50000,
    schedule: 'Manual / Disabled by default',
    creditTimeUTC: '15:00 UTC (8:00 PM PKT)',
  },
  videoBonus: {
    enabled: true,
    defaultRewardCents: 50,
    globalPercent: 100, // 100% = 1.0x of each video's standard reward
    levelPercentages: {
      NEW_USER: 0,
      LEVEL_1: 100,
      LEVEL_2: 125,
      LEVEL_3: 150,
      LEVEL_4: 200,
      LEVEL_5: 250,
    },
    eligibility: '100% verified playback completion (1 reward per ad per 24h cycle: 8:00 PM – 7:59:59 PM)',
    rewardPoolUSD: 25000,
    schedule: '24-Hour Cycle (8:00 PM – 7:59:59 PM)',
    creditTimeUTC: '15:00 UTC (8:00 PM PKT)',
  },
  referralBonus: {
    enabled: true,
    eligibility: 'Referred user first qualifying package subscription only',
    rewardPoolUSD: 50000,
    schedule: 'Instant upon Qualification',
    creditTimeUTC: 'Instant',
  },
};

export const DEFAULT_LIVE_POPUP_SETTINGS = {
  enabled: true,
  intervalSeconds: 6,
  durationSeconds: 5,
};

export const DEFAULT_LIVE_POPUPS = [
  { eventType: 'Withdrawal Approved', amountText: '$50', timeText: '2 minutes ago' },
  { eventType: 'Withdrawal Successful', amountText: '$120', timeText: '5 minutes ago' },
  { eventType: 'Withdrawal Approved', amountText: '$85', timeText: '7 minutes ago' },
  { eventType: 'Package Upgraded', amountText: '$100', timeText: '9 minutes ago' },
  { eventType: 'Withdrawal Successful', amountText: '$240', timeText: '12 minutes ago' },
  { eventType: 'Withdrawal Approved', amountText: '$35', timeText: '15 minutes ago' },
  { eventType: 'Referral Commission Paid', amountText: '$15', timeText: '18 minutes ago' },
  { eventType: 'Withdrawal Successful', amountText: '$75', timeText: '21 minutes ago' },
  { eventType: 'Withdrawal Approved', amountText: '$190', timeText: '24 minutes ago' },
  { eventType: 'Package Activated', amountText: '$50', timeText: '28 minutes ago' },
  { eventType: 'Withdrawal Successful', amountText: '$60', timeText: '31 minutes ago' },
  { eventType: 'Withdrawal Approved', amountText: '$310', timeText: '35 minutes ago' },
  { eventType: 'Daily Ads Reward Claimed', amountText: '$25', timeText: '38 minutes ago' },
  { eventType: 'Withdrawal Successful', amountText: '$45', timeText: '42 minutes ago' },
  { eventType: 'Withdrawal Approved', amountText: '$150', timeText: '46 minutes ago' },
  { eventType: 'Package Upgraded', amountText: '$450', timeText: '50 minutes ago' },
  { eventType: 'Withdrawal Successful', amountText: '$95', timeText: '54 minutes ago' },
  { eventType: 'Withdrawal Approved', amountText: '$210', timeText: '1 hour ago' },
  { eventType: 'Milestone Bonus Paid', amountText: '$100', timeText: '1 hour ago' },
  { eventType: 'Withdrawal Successful', amountText: '$130', timeText: '1 hour ago' },
];

export const DEFAULT_NOTIFICATION_SETTINGS = {
  registration: true,
  depositSubmitted: true,
  depositApproved: true,
  depositRejected: true,
  videoCompleted: true,
  rewardCredited: true,
  referralQualified: true,
  rankMilestone: true,
  withdrawalLifecycle: true,
  supportReplies: true,
  supportEscalations: true,
};

export const DEFAULT_LANDING_CONTENT = {
  badgeText: 'U-Ads • Verified Video Ads & USD Earnings',
  heroTitle: 'Watch Verified Ads & Earn Real USD Rewards',
  heroHighlight: '',
  heroSubtitle:
    'Advertisers pay U-Ads to run their ads — 95% is shared with members who watch them. Choose a lifetime package, watch daily ads, and withdraw your earnings in USD.',
  authBannerImageUrl: '',
  referralBannerImageUrl: '',
  companyInfoEnabled: true,
  companyInfoButtonText: 'Verified Company Details',
  authBottomBannerImageUrl: '',
  authBottomBannerLink: '',
  authBottomBannerOnSignup: true,
  packagesBannerTitle: 'Lifetime Packages (USD)',
  packagesBannerSubtitle:
    'Pay once and stay a member for life. Upgrading charges only the price difference between your current plan and the new tier.',
  halalSectionTitle: 'How Your Earnings Work (Halal 95% Ad-Revenue Share)',
  halalSectionBody:
    'You earn money by watching ads. Advertisers pay U-Ads to show their ads to our members. 95% of the money advertisers pay is shared with the members who watch those ads — that is where your earnings come from, and that is what makes them halal. The bigger your package, the bigger your share of every ad you watch. Your package is a lifetime subscription: watch ads, and keep earning.',
  videoPreviewHeading: 'Featured Ad Campaigns',
  videoPreviewSubtitle:
    'Explore active ad campaigns in the catalog. Unlock higher daily ad limits and per-ad rewards as your package level advances.',
  rewardsHeading: 'Transparent Earnings & Rewards',
  rewardsSubtitle:
    'Your balance shows your real withdrawable earnings across Video Ad Rewards, Daily Referral Commissions, and Bonuses.',
  contactHeading: 'Contact & 24/7 Customer Support',
  contactSubtitle:
    'Need help with deposits, packages, or payouts? Our support team responds directly through live chat and email.',
  contactEmail: 'support@u-ads.com',
  contactPhone: '+1 (800) 555-0194',
  contactHours: '24/7 Live Support • Deposit Verification: 10–30 Minutes',
  contactAddress: 'U-Ads Digital Operations Center, Suite 400',
  announcementBanner: '',
  announcementEnabled: false,
};

export class BootstrapService {
  /** Generate a unique numeric-only referral code (1 to 5 digits, Item #46) */
  static async generateUniqueNumericReferralCode(txClient: any = prisma): Promise<string> {
    for (let attempt = 0; attempt < 40; attempt++) {
      const num = Math.floor(10000 + Math.random() * 90000); // 10000..99999
      const code = String(num);
      const exists = await txClient.user.findUnique({ where: { referralCode: code }, select: { id: true } });
      if (!exists) return code;
    }
    // Sequential fallback within 1..99999
    const all = await txClient.user.findMany({ select: { referralCode: true } });
    const used = new Set(all.map((u: any) => u.referralCode));
    for (let n = 10001; n <= 99999; n++) {
      if (!used.has(String(n))) return String(n);
    }
    return String(Math.floor(10000 + Math.random() * 90000));
  }

  static async ensurePlatformDefaults() {
    // 1. System USD Wallet Accounts
    const systemAccounts = [
      'SYSTEM_CASH_CRYPTO',
      'SYSTEM_CASH_EASYPAISA',
      'SYSTEM_CASH_JAZZCASH',
      'SYSTEM_REVENUE_PACKAGES',
      'SYSTEM_EXPENSE_REWARDS',
      'SYSTEM_EXPENSE_REFERRALS',
      'SYSTEM_ADJUSTMENT',
    ];

    for (const accType of systemAccounts) {
      const exists = await prisma.walletAccount.findFirst({
        where: { userId: null, accountType: accType, currency: 'USD' },
      });
      if (!exists) {
        await prisma.walletAccount.create({
          data: {
            userId: null,
            accountType: accType,
            currency: 'USD',
            balanceCents: 0,
          },
        });
      }
    }

    // 2. Backfill missing memberCodes & migrate legacy alphanumeric referralCodes to unique 5-digit numbers (Item #46)
    const usersWithoutCode = await prisma.user.findMany({
      where: { memberCode: null },
      select: { id: true },
    });
    for (const u of usersWithoutCode) {
      const code = `UAD-${u.id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;
      await prisma.user.update({
        where: { id: u.id },
        data: { memberCode: code },
      }).catch(() => {});
    }

    const allUsersForRefMigration = await prisma.user.findMany({
      select: { id: true, referralCode: true },
    });
    for (const u of allUsersForRefMigration) {
      if (!/^\d{1,5}$/.test(u.referralCode || '')) {
        const numericCode = await this.generateUniqueNumericReferralCode();
        await prisma.user.update({
          where: { id: u.id },
          data: { referralCode: numericCode },
        }).catch(() => {});
      }
    }

    // 3. Ensure Payment Channels — upsert defaults & repair Meezan Bank to PKR @ 278 (Item #43)
    const defaultMethods = [
      {
        code: 'CRYPTO_USDT',
        name: 'USDT (TRC-20 Network)',
        currency: 'USD',
        exchangeRate: 1,
        accountTitle: 'U-Ads Treasury Custody (TRC-20)',
        accountNumber: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
        instructions:
          'Send exact USDT (TRC-20) amount to the wallet address above, then upload your receipt screenshot (and optional TxHash). Verified within 10–30 minutes.',
        minAmountCents: 2000, // $20.00
        maxAmountCents: 5000000, // $50,000.00
        isActive: true,
      },
      {
        code: 'PAK_MEEZAN_BANK',
        name: 'Meezan Bank (Pakistan)',
        currency: 'PKR',
        exchangeRate: 278,
        accountTitle: 'U-Ads Pakistan Operations',
        accountNumber: 'PK00MEZN0000000000000000',
        instructions:
          'Send exact PKR equivalent to the Pakistani account above and upload your payment receipt screenshot.',
        minAmountCents: 2000,
        maxAmountCents: 5000000,
        isActive: true,
      },
    ];
    // Seed default channels ONLY on a brand-new empty database — NEVER resurrect channels Super Admin deleted!
    const existingMethodsCount = await prisma.paymentMethod.count();
    if (existingMethodsCount === 0) {
      for (const pm of defaultMethods) {
        await prisma.paymentMethod.upsert({
          where: { code: pm.code },
          update: {},
          create: pm,
        });
      }
    }
    // Item #43: Fix any existing Meezan Bank channel accidentally saved as USD -> proper PKR @ 278
    const meezanChannels = await prisma.paymentMethod.findMany({
      where: {
        OR: [
          { name: { contains: 'Meezan' } },
          { code: { contains: 'PAKISTANI' } },
        ],
      },
    });
    for (const mc of meezanChannels) {
      if (mc.currency !== 'PKR' || !mc.exchangeRate || mc.exchangeRate <= 1) {
        await prisma.paymentMethod.update({
          where: { id: mc.id },
          data: {
            currency: 'PKR',
            exchangeRate: 278,
            instructions: (mc.instructions || 'Send exact PKR equivalent to the account above and upload your receipt.')
              .replace(/\$1\s*=\s*280\s*pkr/gi, '$1 = 278 PKR'),
          },
        }).catch(() => {});
      }
    }

    // Item #15, #16, #17: Clean up known live DB spelling mistakes & level label conflicts on packages
    const existingPkgs = await prisma.package.findMany({ orderBy: { priceCents: 'asc' } });
    for (const p of existingPkgs) {
      const updates: any = {};
      if (p.name === 'Basic.') updates.name = 'Basic';
      if (p.name === 'Platinium') updates.name = 'Platinum';
      if (p.description && /payning/i.test(p.description)) {
        updates.description = p.description.replace(/payning/gi, 'paying');
      }
      if (p.features && /payning/i.test(p.features)) {
        updates.features = p.features.replace(/payning/gi, 'paying');
      }
      const lowerName = (updates.name || p.name).toLowerCase();
      if (lowerName.includes('vip') && (!p.levelLabel || p.levelLabel.toUpperCase() === 'LEVEL 5')) {
        // Only assign LEVEL 6 if there are 5+ packages (e.g. Starter, Basic, Premium, Gold, Platinum, VIP)
        if (existingPkgs.length >= 6) updates.levelLabel = 'LEVEL 6';
      }
      if (Object.keys(updates).length > 0) {
        await prisma.package.update({ where: { id: p.id }, data: updates }).catch(() => {});
      }
    }

    // 4. Ensure 4 Default Packages (USD Only)
    const pkgCount = await prisma.package.count();
    if (pkgCount === 0) {
      const packages = [
        {
          name: 'Starter',
          priceCents: 2000,
          currency: 'USD',
          videoLimit: 2,
          badge: 'Essential',
          description: 'Entry tier unlocking 2 verified video campaigns and rewards.',
          features: JSON.stringify([
            'Access to 2 curated video campaigns',
            'Automatic server-verified reward credits',
            'USD Wallet & immutable ledger access',
            '24/7 customer support desk',
          ]),
          isActive: true,
        },
        {
          name: 'Basic',
          priceCents: 5000,
          currency: 'USD',
          videoLimit: 6,
          badge: 'Popular',
          description: 'Expanded catalog access for active members.',
          features: JSON.stringify([
            'Access to 6 curated video campaigns',
            'Eligible for Level & Video engagement rewards',
            'Full referral commission & rank eligibility',
            'Priority live support queue',
          ]),
          isActive: true,
        },
        {
          name: 'Premium',
          priceCents: 10000,
          currency: 'USD',
          videoLimit: 15,
          badge: 'Best Value',
          description: 'Professional tier with 15 video slots and milestone progression.',
          features: JSON.stringify([
            'Access to 15 high-reward video campaigns',
            'Higher daily level bonus eligibility',
            'Gold & Platinum referral milestone fast-track',
            'Dedicated account support',
          ]),
          isActive: true,
        },
        {
          name: 'VIP',
          priceCents: 50000,
          currency: 'USD',
          videoLimit: 60,
          badge: 'All-Inclusive',
          description: 'Maximum unrestricted access across the video library.',
          features: JSON.stringify([
            'Access up to 60 video campaigns',
            'Maximum referral & milestone tier access',
            'Priority withdrawal settlement review',
            '24/7 VIP support desk',
          ]),
          isActive: true,
        },
      ];
      for (const pkg of packages) {
        await prisma.package.upsert({
          where: { name: pkg.name },
          update: pkg,
          create: pkg,
        });
      }
    } else {
      // Item #6: Ensure VIP package exists and is active even on existing DBs where VIP was missing or inactive
      const vipPkg = await prisma.package.findFirst({
        where: { name: { in: ['VIP', 'Vip', 'vip'] } },
      });
      if (!vipPkg) {
        await prisma.package.create({
          data: {
            name: 'VIP',
            priceCents: 50000,
            currency: 'USD',
            videoLimit: 60,
            badge: 'All-Inclusive',
            description: 'Maximum unrestricted access across the video library.',
            features: JSON.stringify([
              'Access up to 60 video campaigns',
              'Maximum referral & milestone tier access',
              'Priority withdrawal settlement review',
              '24/7 VIP support desk',
            ]),
            isActive: true,
          },
        }).catch(() => {});
      } else if (!vipPkg.isActive) {
        await prisma.package.update({
          where: { id: vipPkg.id },
          data: { isActive: true },
        }).catch(() => {});
      }
    }

    // Item #9: Never keep any IP address recorded for Super Admin accounts or Super Admin audit logs
    const superAdmins = await prisma.user.findMany({
      where: { role: 'SUPER_ADMIN' },
      select: { id: true },
    });
    if (superAdmins.length > 0) {
      const saIds = superAdmins.map((sa) => sa.id);
      await prisma.user.updateMany({
        where: { id: { in: saIds } },
        data: { registrationIp: null, lastLoginIp: null },
      }).catch(() => {});
      await prisma.auditLog.updateMany({
        where: { userId: { in: saIds }, ipAddress: { not: null } },
        data: { ipAddress: null },
      }).catch(() => {});
    }

    // 5. Ensure Initial 10 Videos (using verified HTTP 200 public MP4 streams)
    const verifiedMp4Streams = [
      { url: 'https://media.w3.org/2010/05/sintel/trailer.mp4', dur: 52 },
      { url: 'https://media.w3.org/2010/05/bunny/trailer.mp4', dur: 33 },
      { url: 'https://vjs.zencdn.net/v/oceans.mp4', dur: 46 },
      { url: 'https://filesamples.com/samples/video/mp4/sample_640x360.mp4', dur: 13 },
      { url: 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4', dur: 5 },
      { url: 'https://media.w3.org/2010/05/sintel/trailer.mp4', dur: 52 },
      { url: 'https://media.w3.org/2010/05/bunny/trailer.mp4', dur: 33 },
      { url: 'https://vjs.zencdn.net/v/oceans.mp4', dur: 46 },
      { url: 'https://filesamples.com/samples/video/mp4/sample_640x360.mp4', dur: 13 },
      { url: 'https://media.w3.org/2010/05/bunny/trailer.mp4', dur: 33 },
    ];

    const videoCount = await prisma.video.count();
    if (videoCount === 0) {
      const initialVideos = [
        {
          title: 'Global Digital Advertising Fundamentals',
          description: 'Introduction to programmatic media buying, impressions, and brand safety verification.',
          category: 'AI & Systems Architecture',
          minPackageTier: 'Starter',
          durationSeconds: verifiedMp4Streams[0].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[0].url,
        },
        {
          title: 'Audience Telemetry & Engagement Metrics',
          description: 'Understanding verified viewer retention, heartbeat validation, and ad completion quality.',
          category: 'AI & Systems Architecture',
          minPackageTier: 'Starter',
          durationSeconds: verifiedMp4Streams[1].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[1].url,
        },
        {
          title: 'Double-Entry Treasury & Financial Auditing',
          description: 'How institutional digital platforms keep balanced debits, credits, and payout reserves.',
          category: 'Quantitative Finance & Ledgering',
          minPackageTier: 'Basic',
          durationSeconds: verifiedMp4Streams[2].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[2].url,
        },
        {
          title: 'High-Conversion Video Creative Strategy',
          description: 'Designing engaging 15-to-60 second video campaigns that maximize brand recall.',
          category: 'Full-Stack Software Engineering',
          minPackageTier: 'Basic',
          durationSeconds: verifiedMp4Streams[3].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[3].url,
        },
        {
          title: 'Cross-Border USD Digital Settlement Rails',
          description: 'Modern stablecoin and wire verification workflows for transparent digital operations.',
          category: 'Full-Stack Software Engineering',
          minPackageTier: 'Basic',
          durationSeconds: verifiedMp4Streams[4].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1504639725590-34d0984388bd?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[4].url,
        },
        {
          title: 'Brand Risk Protection & Fraud Prevention',
          description: 'Detecting non-human traffic, replay tampering, and invalid session claims in real time.',
          category: 'Cybersecurity & Cryptography',
          minPackageTier: 'Premium',
          durationSeconds: verifiedMp4Streams[5].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[5].url,
        },
        {
          title: 'Quantitative Performance Attribution',
          description: 'Measuring campaign ROI, position-based affiliate attribution, and cohort retention.',
          category: 'Quantitative Finance & Ledgering',
          minPackageTier: 'Premium',
          durationSeconds: verifiedMp4Streams[6].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[6].url,
        },
        {
          title: 'Scaling Multi-Region Digital Networks',
          description: 'Building resilient cloud delivery pipelines for global media distribution.',
          category: 'Venture Creation & Scaling',
          minPackageTier: 'Premium',
          durationSeconds: verifiedMp4Streams[7].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[7].url,
        },
        {
          title: 'Enterprise Governance & Regulatory Compliance',
          description: 'Operational transparency, audit logging, and strict separation of financial duties.',
          category: 'Executive Leadership & Strategy',
          minPackageTier: 'VIP',
          durationSeconds: verifiedMp4Streams[8].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[8].url,
        },
        {
          title: 'Strategic Media Leadership & Growth',
          description: 'Executive playbook for sustaining creator ecosystems and enterprise sponsor partnerships.',
          category: 'Executive Leadership & Strategy',
          minPackageTier: 'VIP',
          durationSeconds: verifiedMp4Streams[9].dur,
          rewardAmountCents: 50,
          thumbnailUrl: 'https://images.unsplash.com/photo-1497215728101-856f4ea42174?auto=format&fit=crop&w=800&q=80',
          videoUrl: verifiedMp4Streams[9].url,
        },
      ];

      let idx = 1;
      const tierToLevel: Record<string, string> = {
        Starter: 'LEVEL_1',
        Basic: 'LEVEL_2',
        Premium: 'LEVEL_3',
        VIP: 'LEVEL_4',
      };
      for (const v of initialVideos) {
        await prisma.video.create({
          data: {
            ...v,
            minAccountLevel: tierToLevel[v.minPackageTier] || 'LEVEL_1',
            orderIndex: idx,
            isPublished: true,
            rewardEligible: true,
          },
        });
        idx++;
      }
    } else {
      // Auto-repair any existing seeded videos pointing to the deprecated 403 Google gtv-videos-bucket
      const brokenVideos = await prisma.video.findMany({
        where: { videoUrl: { contains: 'commondatastorage.googleapis.com/gtv-videos-bucket' } },
        orderBy: { orderIndex: 'asc' },
      });
      for (let i = 0; i < brokenVideos.length; i++) {
        const replacement = verifiedMp4Streams[i % verifiedMp4Streams.length];
        await prisma.video.update({
          where: { id: brokenVideos[i].id },
          data: {
            videoUrl: replacement.url,
            durationSeconds: replacement.dur,
          },
        });
      }

      // Sync minAccountLevel to match minPackageTier for any legacy videos stuck at default LEVEL_1
      const tierToLevel: Record<string, string> = {
        Basic: 'LEVEL_2',
        Premium: 'LEVEL_3',
        VIP: 'LEVEL_4',
      };
      for (const [tier, lvl] of Object.entries(tierToLevel)) {
        await prisma.video.updateMany({
          where: { minPackageTier: tier, minAccountLevel: 'LEVEL_1' },
          data: { minAccountLevel: lvl },
        });
      }

      // Part 9: Normalize legacy catalog videos (without custom per-video %) to uniform base reward 50 cents ($0.50)
      await prisma.video.updateMany({
        where: {
          rewardPercentageBps: null,
          rewardAmountCents: { in: [75, 100, 150] },
        },
        data: { rewardAmountCents: 50 },
      });

      // Part 8: Replace any stray test/song videos in the live member catalog with genuine advertising campaigns
      const allExistingVideos = await prisma.video.findMany({ orderBy: { orderIndex: 'asc' } });
      const testVideoReplacements = [
        {
          title: 'Global Brand Storytelling & Digital Reach',
          description: 'Sponsored showcase demonstrating high-impact brand storytelling for international consumer audiences.',
          category: 'AI & Systems Architecture',
          thumbnailUrl: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=800&q=80',
        },
        {
          title: 'Next-Gen Consumer E-Commerce Ad Spotlight',
          description: 'Verified advertiser showcase featuring modern retail growth campaigns and viewer engagement insights.',
          category: 'Venture Creation & Scaling',
          thumbnailUrl: 'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=800&q=80',
        },
      ];
      let replIdx = 0;
      for (const vid of allExistingVideos) {
        if (/\b(test|testing|song|music|demo video)\b/i.test(vid.title || '')) {
          const rep = testVideoReplacements[replIdx % testVideoReplacements.length];
          const stream = verifiedMp4Streams[replIdx % verifiedMp4Streams.length];
          await prisma.video.update({
            where: { id: vid.id },
            data: {
              title: rep.title,
              description: rep.description,
              category: rep.category,
              thumbnailUrl: rep.thumbnailUrl,
              videoUrl: stream.url,
              durationSeconds: stream.dur,
            },
          });
          replIdx++;
        }
      }
    }

    // 5b. Pre-load 20 Live Activity Popups if empty (Part 2 #6)
    const popupCount = await prisma.liveActivityPopup.count();
    if (popupCount === 0) {
      for (let i = 0; i < DEFAULT_LIVE_POPUPS.length; i++) {
        await prisma.liveActivityPopup.create({
          data: {
            ...DEFAULT_LIVE_POPUPS[i],
            isActive: true,
            orderIndex: i + 1,
          },
        });
      }
    }

    // 6. Account Levels & Official Company Documents
    await AccountLevelService.ensureDefaultLevels();
    await CompanyDocumentService.ensureInitialDocuments();

    // 6b. Part 8: Recalculate EVERY existing member's accountLevel from their active lifetime package
    try {
      const [allPackages, activePurchases] = await Promise.all([
        prisma.package.findMany({ orderBy: { priceCents: 'asc' } }),
        prisma.packagePurchase.findMany({
          where: { status: 'ACTIVE' },
          orderBy: { purchasedAt: 'desc' },
          include: {
            user: { select: { id: true, accountLevel: true } },
            package: { select: { name: true } },
          },
        }),
      ]);
      const seenUserIds = new Set<string>();
      for (const p of activePurchases) {
        if (!p.user || seenUserIds.has(p.userId)) continue;
        seenUserIds.add(p.userId);
        const pkgName = p.package?.name || p.packageName;
        const expectedLevel = AccountLevelService.mapPackageToLevel(pkgName, allPackages);
        if (expectedLevel && p.user.accountLevel !== expectedLevel) {
          await prisma.user.update({
            where: { id: p.userId },
            data: { accountLevel: expectedLevel },
          });
          await prisma.accountLevelHistory.create({
            data: {
              userId: p.userId,
              oldLevel: p.user.accountLevel || 'NEW_USER',
              newLevel: expectedLevel,
              reason: `Synchronized account level to match active ${pkgName} lifetime package`,
              adjustedById: 'SYSTEM',
            },
          });
        }
      }

      // Part 7: Members with NO active package must NEVER carry stale level labels (reset to NEW_USER)
      await prisma.user.updateMany({
        where: {
          role: 'USER',
          accountLevel: { not: 'NEW_USER' },
          packagePurchases: { none: { status: 'ACTIVE' } },
        },
        data: { accountLevel: 'NEW_USER' },
      });

      // Part 7: Keep AccountLevelConfig video limits aligned with packages (2 / 5 / 8 / 10)
      const alignedLimits: Record<string, number> = {
        LEVEL_1: 2,
        LEVEL_2: 5,
        LEVEL_3: 8,
        LEVEL_4: 10,
      };
      for (const [levelKey, videoLimit] of Object.entries(alignedLimits)) {
        await prisma.accountLevelConfig.updateMany({
          where: { levelKey },
          data: { videoLimit },
        });
      }
    } catch {
      // Non-blocking startup sync
    }

    // 7. System Config Defaults (USD Only, Theme, Referral Config, Bonus Settings, Notifications, Landing CMS)
    const defaultJsonSettings: Array<{ key: string; value: string; description: string }> = [
      {
        key: 'DEFAULT_THEME',
        value: 'orange',
        description: 'Platform default color theme for new & pre-login visitors (orange or green)',
      },
      {
        key: 'REWARDS_ENABLED',
        value: 'true',
        description: 'Enable or disable video completion engagement rewards',
      },
      {
        key: 'COMMISSIONS_ENABLED',
        value: 'true',
        description: 'Enable or disable affiliate referral commissions',
      },
      {
        key: 'MAINTENANCE_MODE',
        value: 'false',
        description: 'Emergency platform maintenance mode toggle',
      },
      {
        key: 'MIN_WITHDRAWAL_USD_CENTS',
        value: '1000',
        description: 'Minimum withdrawal amount in USD dollars (default $10.00)',
      },
      {
        key: 'DEPOSIT_VERIFICATION_TIME_TEXT',
        value: '10–30 minutes',
        description: 'Standard deposit verification turnaround displayed platform-wide',
      },
      {
        key: 'SUPPORT_REASSIGN_TIMEOUT_SECONDS',
        value: '180',
        description: 'Auto-reassign support chat if assigned agent does not reply within timeout',
      },
      {
        key: 'DAILY_RESET_HOUR',
        value: '20',
        description: 'Daily 24-hour claim cycle reset hour (0-23, default 20 = 8:00 PM to next day 7:59:59 PM). Unclaimed rewards expire at cutoff.',
      },
      {
        key: 'LIVE_POPUP_SETTINGS',
        value: JSON.stringify(DEFAULT_LIVE_POPUP_SETTINGS),
        description: 'Master toggle, interval, and display duration for member homepage live activity popups',
      },
      {
        key: 'REFERRAL_CONFIG',
        value: JSON.stringify(DEFAULT_REFERRAL_CONFIG),
        description: 'Configurable referral rank ranges, position commission rates, milestones, and minimum qualifying transaction USD',
      },
      {
        key: 'BONUS_SETTINGS',
        value: JSON.stringify(DEFAULT_BONUS_SETTINGS),
        description: 'Configurable Account/Level Bonus, Video Bonus, and Referral Bonus policies',
      },
      {
        key: 'NOTIFICATION_SETTINGS',
        value: JSON.stringify(DEFAULT_NOTIFICATION_SETTINGS),
        description: 'Toggle in-app notifications per platform event',
      },
      {
        key: 'LANDING_CONTENT',
        value: JSON.stringify(DEFAULT_LANDING_CONTENT),
        description: 'Editable landing page hero, video preview, rewards, and contact section content',
      },
      {
        key: 'NEW_USER_AUTO_CREDIT',
        value: JSON.stringify(DEFAULT_NEW_USER_AUTO_CREDIT),
        description: 'Automatic Credit Balance granted to every new user upon registration (Item #3)',
      },
      {
        key: 'CHAT_RETENTION_SETTINGS',
        value: JSON.stringify(DEFAULT_CHAT_RETENTION),
        description: 'Automatic chat expiry hours for members (default 24h) and days for admins (default 7d) (Item #28)',
      },
      {
        key: 'COMMUNITY_BUTTONS',
        value: JSON.stringify(DEFAULT_COMMUNITY_BUTTONS),
        description: 'Configurable community buttons shown on member home page after ads section (Item #32)',
      },
    ];

    for (const s of defaultJsonSettings) {
      const existing = await prisma.systemSetting.findUnique({ where: { key: s.key } });
      if (!existing) {
        await prisma.systemSetting.create({ data: s });
      } else if (s.key === 'DAILY_RESET_HOUR') {
        const expectedDesc =
          'Daily 24-hour claim cycle reset hour (0-23, default 20 = 8:00 PM PKT to next day 7:59:59 PM PKT). Unclaimed rewards expire at cutoff.';
        if (existing.description !== expectedDesc) {
          await prisma.systemSetting.update({
            where: { key: s.key },
            data: { description: expectedDesc },
          });
        }
      } else if (s.key === 'REFERRAL_CONFIG') {
        try {
          const parsed = JSON.parse(existing.value || '{}');
          let dirty = false;
          if (typeof parsed.firstTransactionEnabled !== 'boolean') {
            parsed.firstTransactionEnabled = true;
            dirty = true;
          }
          if (typeof parsed.dailyCommissionEnabled !== 'boolean') {
            parsed.dailyCommissionEnabled = true;
            dirty = true;
          }
          if (typeof parsed.depthCommissionEnabled !== 'boolean') {
            parsed.depthCommissionEnabled = false;
            dirty = true;
          }
          if (!Array.isArray(parsed.depthRates)) {
            parsed.depthLevels = 3;
            parsed.depthRates = [20, 5, 2];
            dirty = true;
          }
          if (!parsed.purchaseTierCommissions) {
            parsed.purchaseTierCommissions = DEFAULT_REFERRAL_CONFIG.purchaseTierCommissions;
            dirty = true;
          }
          // Item #12: Enforce canonical rank table (New Member / Gold $20 / Platinum $100 / Diamond $500 / Rank 4 $1000 / Rank 5 $2500)
          if (parsed._canonicalRanksV2 !== true) {
            parsed.ranks = CANONICAL_RANKS;
            parsed._canonicalRanksV2 = true;
            dirty = true;
          }
          if (dirty) {
            await prisma.systemSetting.update({
              where: { key: s.key },
              data: { value: JSON.stringify(parsed) },
            });
          }
        } catch {
          // ignore malformed json
        }
      } else if (s.key === 'BONUS_SETTINGS') {
        try {
          const parsed = JSON.parse(existing.value || '{}');
          let dirty = false;
          if (parsed?.accountLevelBonus?.creditTimeUTC === '00:00 UTC') {
            parsed.accountLevelBonus.creditTimeUTC = DEFAULT_BONUS_SETTINGS.accountLevelBonus.creditTimeUTC;
            dirty = true;
          }
          if (parsed?.accountLevelBonus && parsed.accountLevelBonus._defaultOffSynced !== true) {
            parsed.accountLevelBonus.enabled = false;
            parsed.accountLevelBonus._defaultOffSynced = true;
            dirty = true;
          }
          if (!parsed.videoBonus?.globalPercent || !parsed.videoBonus?.levelPercentages) {
            parsed.videoBonus = {
              ...DEFAULT_BONUS_SETTINGS.videoBonus,
              ...(parsed.videoBonus || {}),
              levelPercentages: {
                ...DEFAULT_BONUS_SETTINGS.videoBonus.levelPercentages,
                ...(parsed.videoBonus?.levelPercentages || {}),
              },
            };
            dirty = true;
          }
          if (dirty) {
            await prisma.systemSetting.update({
              where: { key: s.key },
              data: { value: JSON.stringify(parsed) },
            });
          }
        } catch {
          // ignore malformed json
        }
      } else if (s.key === 'LANDING_CONTENT') {
        try {
          const parsed = JSON.parse(existing.value || '{}');
          let dirty = false;
          if (
            typeof parsed.heroTitle === 'string' &&
            parsed.heroTitle.trim().endsWith('&') &&
            !parsed.heroHighlight
          ) {
            parsed.heroTitle = 'Watch Verified Campaigns & Earn Real USD Rewards';
            dirty = true;
          }
          // Item #35: Clear old leftover tester announcement banner & normalize phone number
          if (
            typeof parsed.announcementBanner === 'string' &&
            /tester here/i.test(parsed.announcementBanner)
          ) {
            parsed.announcementBanner = '';
            parsed.announcementEnabled = false;
            dirty = true;
          }
          if (parsed.contactPhone && /0199/.test(parsed.contactPhone)) {
            parsed.contactPhone = '+1 (800) 555-0194';
            dirty = true;
          }
          if (dirty) {
            await prisma.systemSetting.update({
              where: { key: s.key },
              data: { value: JSON.stringify(parsed) },
            });
          }
        } catch {
          // ignore malformed json
        }
      }
    }

    // Item #37: Deduplicate exact duplicate live popup entries
    const allPopups = await prisma.liveActivityPopup.findMany({ orderBy: { createdAt: 'asc' } });
    const seenPopups = new Set<string>();
    for (const pop of allPopups) {
      const sig = `${(pop.userName || '').trim().toLowerCase()}|${pop.eventType.trim().toLowerCase()}|${pop.amountText.trim().toLowerCase()}|${pop.timeText.trim().toLowerCase()}`;
      if (seenPopups.has(sig)) {
        await prisma.liveActivityPopup.delete({ where: { id: pop.id } }).catch(() => {});
      } else {
        seenPopups.add(sig);
      }
    }

    // Sync primary Super Admin identity to Olivia Claire (elianarosie8@gmail.com) without touching their password
    const targetEmail = 'elianarosie8@gmail.com';
    const targetName = 'Olivia Claire';
    const existingTarget = await prisma.user.findUnique({ where: { email: targetEmail } });
    if (existingTarget) {
      if (existingTarget.fullName !== targetName) {
        await prisma.user.update({
          where: { id: existingTarget.id },
          data: { fullName: targetName },
        }).catch(() => {});
      }
    } else {
      const primarySuperAdmin =
        (await prisma.user.findUnique({ where: { email: 'admin@innovative.online' } })) ||
        (await prisma.user.findFirst({
          where: { role: 'SUPER_ADMIN', NOT: { email: 'admin@vistarax.com' } },
          orderBy: { createdAt: 'asc' },
        }));
      if (primarySuperAdmin) {
        await prisma.user.update({
          where: { id: primarySuperAdmin.id },
          data: { email: targetEmail, fullName: targetName },
        }).catch(() => {});
      }
    }

    // Item #7: Consolidate legacy FINANCE_ADMIN & CONTENT_ADMIN staff accounts into the unified ADMIN role
    await prisma.user.updateMany({
      where: { role: { in: ['FINANCE_ADMIN', 'CONTENT_ADMIN'] } },
      data: { role: 'ADMIN' },
    }).catch(() => {});

    // Item #12c: Update legacy "USD cents" setting descriptions to clear USD dollars wording
    await prisma.systemSetting.updateMany({
      where: { key: 'MIN_WITHDRAWAL_USD_CENTS' },
      data: { description: 'Minimum withdrawal amount in USD dollars (default $10.00)' },
    }).catch(() => {});
    await prisma.systemSetting.updateMany({
      where: { key: 'MIN_DEPOSIT_USD_CENTS' },
      data: { description: 'Minimum deposit amount in USD dollars (default $20.00)' },
    }).catch(() => {});

    // 8. Clean any legacy VistaraX strings in stored support messages
    const legacyMsgs = await prisma.supportMessage.findMany({
      where: {
        OR: [
          { message: { contains: 'VistaraX' } },
          { senderName: { contains: 'VistaraX' } },
        ],
      },
      select: { id: true, message: true, senderName: true },
    });
    for (const m of legacyMsgs) {
      await prisma.supportMessage.update({
        where: { id: m.id },
        data: {
          message: m.message.replace(/VistaraX/gi, 'U-Ads'),
          senderName: m.senderName.replace(/VistaraX/gi, 'U-Ads'),
        },
      }).catch(() => {});
    }
  }
}
