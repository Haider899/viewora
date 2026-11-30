/**
 * Safe Test-Data Reset Script for U-Ads Production Pre-Launch / Final QA
 * Keeps ONLY the two specified accounts (UAD-64DEF2 & UAD-37C2C0) plus all
 * platform configuration (Packages, Payment Channels, Videos, Documents, CMS,
 * Live Popups, System Settings) and wipes all test users + test ledger/activity.
 *
 * Usage:
 *   cd /var/www/viewora/server
 *   node prisma/reset-test-users.cjs
 */

const { PrismaClient } = require('@prisma/client');

const KEEP_MEMBER_CODES = ['UAD-64DEF2', 'UAD-37C2C0'];

async function main() {
  const prisma = new PrismaClient();
  try {
    const keptUsers = await prisma.user.findMany({
      where: {
        OR: [
          { memberCode: { in: KEEP_MEMBER_CODES } },
          { fullName: { in: ['Innovative Super Admin', 'Developer1'] } },
        ],
      },
      select: { id: true, fullName: true, email: true, memberCode: true, role: true },
    });

    if (keptUsers.length === 0) {
      console.error('❌ ABORTED: Could not find UAD-64DEF2 or UAD-37C2C0 in database. Nothing was deleted.');
      process.exit(1);
    }

    const keepIds = keptUsers.map((u) => u.id);
    const totalUsersBefore = await prisma.user.count();

    console.log('✅ Keeping these accounts:');
    for (const u of keptUsers) {
      console.log(`   - ${u.fullName} | ${u.memberCode} | ${u.email} | ${u.role}`);
    }
    console.log(`🧹 Deleting ${totalUsersBefore - keptUsers.length} test user(s) and clearing all test financial/activity records...`);

    await prisma.$transaction(async (tx) => {
      // 1. Clear all support chats, direct messages, notifications, audit logs
      await tx.supportMessage.deleteMany({});
      await tx.supportConversation.deleteMany({});
      await tx.adminDirectMessage.deleteMany({});
      await tx.notification.deleteMany({});
      await tx.auditLog.deleteMany({});

      // 2. Clear all video sessions, reward claims & daily claims/batches
      await tx.rewardClaim.deleteMany({});
      await tx.videoSession.deleteMany({});
      await tx.dailyRewardClaim.deleteMany({});
      await tx.dailyBonusBatch.deleteMany({});

      // 3. Clear all referral commissions, milestones, revenue events & package purchases
      await tx.referralCommission.deleteMany({});
      await tx.referralMilestoneClaim.deleteMany({});
      await tx.revenueEvent.deleteMany({});
      await tx.packagePurchase.deleteMany({});

      // 4. Clear all deposits, withdrawals, verifications & level/lock history
      await tx.depositRequest.deleteMany({});
      await tx.withdrawalRequest.deleteMany({});
      await tx.userVerification.deleteMany({});
      await tx.accountLevelHistory.deleteMany({});
      await tx.accountLockHistory.deleteMany({});

      // 5. Clear double-entry ledger entries & transactions (keeps 100% balanced $0.00 state)
      await tx.ledgerEntry.deleteMany({});
      await tx.ledgerTransaction.deleteMany({});

      // 6. Unassign any video assigned to a deleted test user (preserve all videos!)
      await tx.video.updateMany({
        where: { assignedUserId: { notIn: keepIds } },
        data: { assignedUserId: null },
      });

      // 7. Clear any referral links on kept users & reset all kept/system wallet balances to $0.00
      await tx.user.updateMany({
        where: { id: { in: keepIds } },
        data: { referredById: null, isQualifiedReferral: false },
      });

      await tx.walletAccount.deleteMany({
        where: { userId: { not: null, notIn: keepIds } },
      });

      await tx.walletAccount.updateMany({
        data: { balanceCents: 0 },
      });

      // 8. Delete all test users except the 2 kept accounts
      await tx.user.deleteMany({
        where: { id: { notIn: keepIds } },
      });
    });

    const remainingUsers = await prisma.user.findMany({
      select: { fullName: true, memberCode: true, email: true, role: true },
    });

    console.log('\n🎉 Clean reset complete! Remaining accounts:');
    for (const u of remainingUsers) {
      console.log(`   ✔ ${u.fullName} (${u.memberCode}) — ${u.email} [${u.role}]`);
    }
    console.log('\n✔ Preserved: Packages, Payment Channels, Videos, Documents, CMS, Live Popups, System Settings.');
    console.log('✔ Double-entry ledger balanced at $0.00. Ready for fresh final testing!');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('❌ Reset failed:', err);
  process.exit(1);
});
