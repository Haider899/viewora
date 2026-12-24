import { ApiResponse } from '../types/index.js';

const API_BASE = ((import.meta as any).env?.VITE_API_BASE_URL as string) || '/api/v1';

class ApiClient {
  private getToken(): string | null {
    return localStorage.getItem('uads_token') || localStorage.getItem('vistarax_token');
  }

  public setToken(token: string | null) {
    if (token) {
      localStorage.setItem('uads_token', token);
      localStorage.removeItem('vistarax_token'); // remove legacy key
    } else {
      localStorage.removeItem('uads_token');
      localStorage.removeItem('vistarax_token');
    }
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<ApiResponse<T>> {
    const token = this.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        ...options,
        headers,
      });

      const text = await response.text();
      let data: any = {};
      if (text && text.trim().length > 0) {
        try {
          data = JSON.parse(text);
        } catch {
          data = { message: text };
        }
      }

      if (!response.ok) {
        return {
          success: false,
          httpStatus: response.status,
          error: {
            ...(data.error || {
              code: `HTTP_${response.status}`,
              message: data.message || `Request failed with status ${response.status}`,
            }),
            httpStatus: response.status,
          },
        } as any;
      }

      return data;
    } catch (err: any) {
      return {
        success: false,
        error: {
          code: 'NETWORK_ERROR',
          message: err.message || 'Network request failed. Please check connection.',
        },
      };
    }
  }

  // ─── Auth ────────────────────────────────────────────────────────────────
  async login(credentials: { email: string; password: string }) {
    return this.request<{ user: any; token: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(credentials),
    });
  }

  async register(data: { email: string; password: string; fullName: string; phone?: string; referralCode?: string }) {
    return this.request<{ user: any; token: string }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getCurrentUser() {
    return this.request<{ user: any }>('/auth/me');
  }

  async updateProfile(data: { fullName?: string; phone?: string }) {
    return this.request<{ user: any }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async refreshToken() {
    return this.request<{ token: string }>('/auth/refresh-token', { method: 'POST' });
  }

  async changePassword(data: { currentPassword: string; newPassword: string }) {
    return this.request<any>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async forgotPassword(email: string) {
    return this.request<any>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  }

  async resetPassword(data: { email: string; token: string; newPassword: string }) {
    return this.request<any>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateMyTheme(theme: 'orange' | 'green') {
    return this.request<{ id: string; preferredTheme: 'orange' | 'green' }>('/auth/theme', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    });
  }

  async getThemeConfig() {
    return this.request<{
      defaultTheme: 'orange' | 'green';
      authBannerImageUrl: string;
      authBannerHidden?: boolean;
      referralBannerImageUrl?: string;
      companyInfoEnabled?: boolean;
      companyInfoButtonText?: string;
      authBottomBannerImageUrl?: string;
      authBottomBannerLink?: string;
      authBottomBannerOnSignup?: boolean;
      packagesBannerTitle?: string;
      packagesBannerSubtitle?: string;
      halalSectionTitle?: string;
      halalSectionBody?: string;
      rewardCycleText?: string;
      hideVideoCardRewards?: boolean;
      hideUnlockedVideoRewards?: boolean;
      hideLockedVideoRewards?: boolean;
    }>('/theme-config');
  }

  async getWithdrawalLimits() {
    return this.request<{
      minWithdrawalCents: number;
      minWithdrawalUSD: number;
      maxWithdrawalCents: number;
      maxWithdrawalUSD: number;
    }>('/withdrawals/limits');
  }

  async updateAdminWithdrawalLimits(data: { minWithdrawalUSD: number; maxWithdrawalUSD: number }) {
    return this.request<{
      minWithdrawalCents: number;
      minWithdrawalUSD: number;
      maxWithdrawalCents: number;
      maxWithdrawalUSD: number;
    }>('/admin/withdrawal-limits', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getCurrencyRates() {
    return this.request<{
      rates: Record<string, number>;
      currencies: Array<{ code: string; label: string; country: string; rate: number }>;
    }>('/currency-rates');
  }

  async updateAdminCurrencyRates(rates: Record<string, number>) {
    return this.request<Record<string, number>>('/admin/currency-rates', {
      method: 'PUT',
      body: JSON.stringify({ rates }),
    });
  }

  async adminActivateUserPackage(
    userId: string,
    packageId: string,
    downgradeTask?: {
      enabled: boolean;
      codeMode: 'OWN_CODE' | 'TASK_CODE';
      requiredPackages: Array<{ packageId: string; count: number }>;
      customMessage?: string;
    }
  ) {
    return this.request<any>(`/admin/users/${userId}/activate-package`, {
      method: 'POST',
      body: JSON.stringify({ packageId, downgradeTask }),
    });
  }

  async updateAdminDefaultTheme(theme: 'orange' | 'green') {
    return this.request<{ defaultTheme: 'orange' | 'green' }>('/admin/default-theme', {
      method: 'PUT',
      body: JSON.stringify({ theme }),
    });
  }

  async probeAdminVideoDuration(videoUrl: string) {
    return this.request<{ durationSeconds: number | null }>('/admin/videos/probe-duration', {
      method: 'POST',
      body: JSON.stringify({ videoUrl }),
    });
  }

  async getSupportMemberSummary(conversationId: string) {
    return this.request<any>(`/admin/support/conversations/${conversationId}/member-summary`);
  }

  async triggerDailyReferralSettlement(options?: { cycleKey?: string; useCurrentCycle?: boolean }) {
    return this.request<any>('/admin/referrals/settle-daily', {
      method: 'POST',
      body: JSON.stringify(options || {}),
    });
  }

  // ─── Packages ────────────────────────────────────────────────────────────
  async getPackages() {
    return this.request<any[]>('/packages');
  }

  async purchasePackage(
    packageId: string,
    currency: string = 'USD',
    paymentSource: 'SUBSCRIPTION_CREDIT' | 'EARNINGS' | 'COMBINED' = 'COMBINED'
  ) {
    return this.request<any>('/packages/purchase', {
      method: 'POST',
      body: JSON.stringify({ packageId, currency, paymentSource }),
    });
  }

  async getMyPurchases() {
    return this.request<any[]>('/packages/my-purchases');
  }

  async getMyActivePackage() {
    return this.request<any>('/packages/active');
  }

  // ─── Videos ──────────────────────────────────────────────────────────────
  async getVideos(params?: { category?: string; search?: string }) {
    const query = new URLSearchParams();
    if (params?.category) query.append('category', params.category);
    if (params?.search) query.append('search', params.search);
    const queryString = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/videos${queryString}`);
  }

  async getVideo(id: string) {
    return this.request<any>(`/videos/${id}`);
  }

  async startVideoSession(videoId: string) {
    return this.request<{ sessionToken: string }>(`/videos/${videoId}/session`, {
      method: 'POST',
    });
  }

  async sendVideoHeartbeat(
    videoId: string,
    sessionToken: string,
    watchSeconds: number,
    actualDurationSeconds?: number
  ) {
    return this.request<any>(`/videos/${videoId}/heartbeat`, {
      method: 'POST',
      body: JSON.stringify({ sessionToken, watchSeconds, actualDurationSeconds }),
    });
  }

  async claimVideoReward(videoId: string, sessionToken: string) {
    return this.request<any>(`/videos/${videoId}/claim-reward`, {
      method: 'POST',
      body: JSON.stringify({ sessionToken }),
    });
  }

  async getDailyVideoStatus() {
    return this.request<any>('/videos/daily-status');
  }

  async claimDailyVideoReward() {
    return this.request<any>('/videos/daily-claim', {
      method: 'POST',
    });
  }

  // ─── Wallet & Ledger ─────────────────────────────────────────────────────
  async getWalletSummary() {
    return this.request<any>('/wallet/summary');
  }

  async getTransactions(page = 1, pageSize = 20) {
    return this.request<{ entries: any[]; total: number; page: number; pageSize: number }>(
      `/wallet/transactions?page=${page}&pageSize=${pageSize}`
    );
  }

  async transferVideoRewardsToMain(amountCents: number) {
    return this.request<any>('/wallet/transfer-video-rewards', {
      method: 'POST',
      body: JSON.stringify({ amountCents }),
    });
  }

  // ─── Payments / Deposits ─────────────────────────────────────────────────
  async getPaymentMethods() {
    return this.request<any[]>('/payments/methods');
  }

  async createDepositRequest(data: {
    paymentMethodId: string;
    amountCents: number;
    currency: string;
    transactionRef?: string;
    senderPhone?: string;
    senderName?: string;
    proofImageUrl?: string;
    targetPackageId?: string | null;
  }) {
    return this.request<any>('/payments/deposit', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMyDeposits() {
    return this.request<any[]>('/payments/my-deposits');
  }

  // ─── Withdrawals ─────────────────────────────────────────────────────────
  async createWithdrawalRequest(data: {
    amountCents: number;
    currency: string;
    payoutMethod: string;
    country?: string;
    bankName?: string;
    accountTitle: string;
    accountNumber: string;
    sourceWallet?: string;
  }) {
    return this.request<any>('/withdrawals/request', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getMyWithdrawals() {
    return this.request<any[]>('/withdrawals/my-withdrawals');
  }

  // ─── Referrals ───────────────────────────────────────────────────────────
  async getReferralSummary() {
    return this.request<any>('/referrals/summary');
  }

  async getReferralRankProgress() {
    return this.request<any>('/referrals/rank-progress');
  }

  async transferReferralToMainBalance(amountCents: number) {
    return this.request<any>('/referrals/transfer-to-account', {
      method: 'POST',
      body: JSON.stringify({ amountCents }),
    });
  }

  // ─── Notifications ───────────────────────────────────────────────────────
  async getNotifications(page = 1, pageSize = 20) {
    return this.request<any>(`/notifications?page=${page}&pageSize=${pageSize}`);
  }

  async markNotificationRead(id: string) {
    return this.request<any>(`/notifications/${id}/read`, { method: 'PATCH' });
  }

  async markAllNotificationsRead() {
    return this.request<any>('/notifications/read-all', { method: 'POST' });
  }

  // ─── Landing Content (public) ─────────────────────────────────────────────
  async getLandingContent() {
    return this.request<any>('/landing-content');
  }

  // ─── Admin – KPIs & Users ────────────────────────────────────────────────
  async getAdminKpis(params?: { from?: string; to?: string }) {
    const query = new URLSearchParams();
    if (params?.from) query.append('from', params.from);
    if (params?.to) query.append('to', params.to);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any>(`/admin/kpis${qs}`);
  }

  async getAdminUsers(params?: { search?: string; role?: string; status?: string; page?: number }) {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.role) query.append('role', params.role);
    if (params?.status) query.append('status', params.status);
    if (params?.page) query.append('page', params.page.toString());
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<{ users: any[]; total: number }>(`/admin/users${qs}`);
  }

  async updateUserStatus(userId: string, status: string, reason: string) {
    return this.request<any>(`/admin/users/${userId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, reason }),
    });
  }

  async getUserFinancialDossier(userId: string) {
    return this.request<any>(`/admin/users/${userId}/financial-dossier`);
  }

  async getAdminIpGroups(search?: string) {
    const qs = search && search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return this.request<any[]>(`/admin/users/ip-groups${qs}`);
  }

  async sendDirectMessageToUser(
    userId: string,
    data: { subject?: string; message: string; attachmentUrl?: string; attachmentName?: string }
  ) {
    return this.request<any>(`/admin/users/${userId}/message`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async getUserDirectMessagesAdmin(userId: string) {
    return this.request<any[]>(`/admin/users/${userId}/messages`);
  }

  async getMyDirectMessages() {
    return this.request<any[]>('/messages');
  }

  async markDirectMessageRead(messageId: string) {
    return this.request<any>(`/messages/${messageId}/read`, { method: 'POST' });
  }

  async getLivePopups() {
    return this.request<{ settings: { enabled: boolean; intervalSeconds: number; durationSeconds: number }; items: any[] }>('/live-popups');
  }

  async getAdminLivePopups() {
    return this.request<{ settings: { enabled: boolean; intervalSeconds: number; durationSeconds: number }; items: any[] }>('/admin/live-popups');
  }

  async createLivePopup(data: { userName?: string | null; eventType: string; amountText: string; timeText: string; isActive?: boolean }) {
    return this.request<any>('/admin/live-popups', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateLivePopup(
    id: string,
    data: Partial<{ userName: string | null; eventType: string; amountText: string; timeText: string; isActive: boolean; orderIndex: number }>
  ) {
    return this.request<any>(`/admin/live-popups/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async resetSupportAgentPassword(agentId: string, newPassword: string) {
    return this.request<any>(`/admin/support/agents/${agentId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
  }

  async deleteLivePopup(id: string) {
    return this.request<any>(`/admin/live-popups/${id}`, { method: 'DELETE' });
  }

  async updateLivePopupSettings(data: Partial<{ enabled: boolean; intervalSeconds: number; durationSeconds: number }>) {
    return this.request<any>('/admin/live-popups-settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async adminAssignSupportConversation(conversationId: string, agentId: string) {
    return this.request<any>(`/admin/support/conversations/${conversationId}/assign`, {
      method: 'PATCH',
      body: JSON.stringify({ agentId }),
    });
  }

  async manualAdjustUserLevel(userId: string, newLevel: string, reason: string) {
    return this.request<any>(`/admin/users/${userId}/level`, {
      method: 'POST',
      body: JSON.stringify({ newLevel, reason }),
    });
  }

  async lockUserAccount(userId: string, durationDays: number, reason: string) {
    return this.request<any>(`/admin/users/${userId}/lock`, {
      method: 'POST',
      body: JSON.stringify({ durationDays, reason }),
    });
  }

  async unlockUserAccount(userId: string, reason: string) {
    return this.request<any>(`/admin/users/${userId}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async updateUserRole(userId: string, role: string, reason?: string) {
    return this.request<any>(`/admin/users/${userId}/role`, {
      method: 'POST',
      body: JSON.stringify({ role, reason }),
    });
  }

  // ─── Admin – Deposits ────────────────────────────────────────────────────
  async getAdminDeposits(status = 'PENDING') {
    return this.request<any[]>(`/admin/deposits?status=${status}`);
  }

  async reviewDeposit(depositId: string, action: 'APPROVE' | 'REJECT', rejectionReason?: string) {
    return this.request<any>(`/admin/deposits/${depositId}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, rejectionReason }),
    });
  }

  // ─── Admin – Withdrawals ─────────────────────────────────────────────────
  async getAdminWithdrawals(status?: string) {
    const qs = status ? `?status=${status}` : '';
    return this.request<any[]>(`/admin/withdrawals${qs}`);
  }

  async reviewWithdrawal(
    withdrawalId: string,
    action: 'UNDER_REVIEW' | 'APPROVE' | 'PROCESSING' | 'PAID' | 'COMPLETE' | 'REJECT' | 'FAILED',
    payload?: { payoutRef?: string; payoutProofUrl?: string; rejectionReason?: string }
  ) {
    return this.request<any>(`/admin/withdrawals/${withdrawalId}/review`, {
      method: 'POST',
      body: JSON.stringify({ action, ...payload }),
    });
  }

  // ─── Admin – Wallet Adjust ───────────────────────────────────────────────
  async adminAdjustWallet(data: {
    userId: string;
    walletCategory: 'USER_AVAILABLE' | 'USER_REFERRAL' | 'USER_VIDEO_REWARDS' | 'USER_OTHER_REWARDS';
    direction: 'CREDIT' | 'DEBIT';
    amountCents: number;
    reason: string;
  }) {
    return this.request<any>('/admin/wallets/adjust', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  // ─── Admin – Payment Channels ────────────────────────────────────────────
  async getAdminPaymentMethods() {
    return this.request<any[]>('/admin/payment-methods');
  }

  async createAdminPaymentMethod(data: any) {
    return this.request<any>('/admin/payment-methods', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateAdminPaymentMethod(id: string, data: any) {
    return this.request<any>(`/admin/payment-methods/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteAdminPaymentMethod(id: string) {
    return this.request<any>(`/admin/payment-methods/${id}`, {
      method: 'DELETE',
    });
  }

  // ─── Admin – Packages ────────────────────────────────────────────────────
  async adminGetPackages() {
    return this.request<any[]>('/admin/packages');
  }

  async adminCreatePackage(data: any) {
    return this.request<any>('/admin/packages', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async adminUpdatePackage(id: string, data: any) {
    return this.request<any>(`/admin/packages/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async adminDeletePackage(id: string) {
    return this.request<any>(`/admin/packages/${id}`, {
      method: 'DELETE',
    });
  }

  // ─── Admin – Account Levels ──────────────────────────────────────────────
  async getAccountLevels() {
    return this.request<any[]>('/admin/levels');
  }

  async updateAccountLevel(levelKey: string, data: any) {
    return this.request<any>(`/admin/levels/${levelKey}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ─── Admin – Settings (System) ───────────────────────────────────────────
  async getSystemSettings() {
    return this.request<any[]>('/admin/settings');
  }

  async updateSystemSetting(key: string, value: string) {
    return this.request<any>('/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ key, value }),
    });
  }

  // ─── Admin – Referral Config ─────────────────────────────────────────────
  async getReferralConfig() {
    return this.request<any>('/admin/referral-config');
  }

  async updateReferralConfig(data: any) {
    return this.request<any>('/admin/referral-config', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ─── Admin – Bonus Settings ──────────────────────────────────────────────
  async getBonusSettings() {
    return this.request<any>('/admin/bonus-settings');
  }

  async updateBonusSettings(data: any) {
    return this.request<any>('/admin/bonus-settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ─── Admin – Notification Settings ──────────────────────────────────────
  async getNotificationSettings() {
    return this.request<any>('/admin/notification-settings');
  }

  async updateNotificationSettings(data: any) {
    return this.request<any>('/admin/notification-settings', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ─── Admin – Landing CMS ─────────────────────────────────────────────────
  async adminGetLandingContent() {
    return this.request<any>('/admin/landing-content');
  }

  async adminUpdateLandingContent(data: any) {
    return this.request<any>('/admin/landing-content', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  // ─── Admin – Reports & Audit Logs ────────────────────────────────────────
  async getAdminReports(from?: string, to?: string) {
    const query = new URLSearchParams();
    if (from) query.append('from', from);
    if (to) query.append('to', to);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any>(`/admin/reports${qs}`);
  }

  async getAuditLogs(params?: { page?: number; pageSize?: number; action?: string; search?: string }) {
    const query = new URLSearchParams();
    if (params?.page) query.append('page', params.page.toString());
    if (params?.pageSize) query.append('pageSize', params.pageSize.toString());
    if (params?.action) query.append('action', params.action);
    if (params?.search) query.append('search', params.search);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any>(`/admin/audit-logs${qs}`);
  }

  // ─── Admin – Support ─────────────────────────────────────────────────────
  async getAdminSupportConversations(params?: { status?: string; search?: string }) {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.search) query.append('search', params.search);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/admin/support/conversations${qs}`);
  }

  async getAdminSupportConversation(id: string) {
    return this.request<any>(`/admin/support/conversations/${id}`);
  }

  async adminReplySupport(
    conversationId: string,
    data: { message: string; attachmentUrl?: string; attachmentName?: string }
  ) {
    return this.request<any>(`/admin/support/conversations/${conversationId}/reply`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async adminUpdateSupportStatus(conversationId: string, status: string, assignedToId?: string) {
    return this.request<any>(`/admin/support/conversations/${conversationId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, assignedToId }),
    });
  }

  async adminEscalateSupportToSuperAdmin(conversationId: string, reason: string) {
    return this.request<any>(`/admin/support/conversations/${conversationId}/escalate-to-admin`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  }

  async getSupportAgents() {
    return this.request<any[]>('/admin/support/agents');
  }

  async createSupportAgent(data: { email: string; fullName: string; password: string }) {
    return this.request<any>('/admin/support/agents', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async deleteSupportAgent(id: string) {
    return this.request<any>(`/admin/support/agents/${id}`, {
      method: 'DELETE',
    });
  }

  async toggleSupportAgentStatus(id: string, status: 'ACTIVE' | 'SUSPENDED') {
    return this.request<any>(`/admin/support/agents/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async getDailyBonusBatches() {
    return this.request<any>('/admin/bonuses/batches');
  }

  async updateAgentAvailability(status: 'ONLINE' | 'BUSY' | 'OFFLINE') {
    return this.request<any>('/admin/support/agent-status', {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
  }

  // ─── Admin – Videos ──────────────────────────────────────────────────────
  async adminGetVideos(params?: {
    search?: string;
    category?: string;
    filterType?: string;
    assignedUserId?: string;
  }) {
    const query = new URLSearchParams();
    if (params?.search) query.append('search', params.search);
    if (params?.category && params.category !== 'All') query.append('category', params.category);
    if (params?.filterType && params.filterType !== 'ALL') query.append('filterType', params.filterType);
    if (params?.assignedUserId) query.append('assignedUserId', params.assignedUserId);
    const qs = query.toString() ? `?${query.toString()}` : '';
    return this.request<any[]>(`/admin/videos${qs}`);
  }

  async adminCreateVideo(data: {
    title: string;
    description?: string;
    videoUrl: string;
    thumbnailUrl?: string;
    durationSeconds?: number;
    category?: string;
    minPackageTier?: string;
    minAccountLevel?: string;
    assignedUserId?: string | null;
    isPublished?: boolean;
    isLocked?: boolean;
    rewardEligible?: boolean;
    rewardAmountCents?: number;
  }) {
    return this.request<any>('/admin/videos', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async adminUpdateVideo(id: string, data: any) {
    return this.request<any>(`/admin/videos/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async adminDeleteVideo(id: string) {
    return this.request<any>(`/admin/videos/${id}`, {
      method: 'DELETE',
    });
  }

  // ─── Company Documents ───────────────────────────────────────────────────
  async getPublicDocuments() {
    return this.request<any[]>('/documents');
  }

  async getAdminDocuments() {
    return this.request<any[]>('/admin/documents');
  }

  async createAdminDocument(data: any) {
    return this.request<any>('/admin/documents', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateAdminDocument(id: string, data: any) {
    return this.request<any>(`/admin/documents/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteAdminDocument(id: string) {
    return this.request<any>(`/admin/documents/${id}`, {
      method: 'DELETE',
    });
  }

  // ─── Support – User-facing ───────────────────────────────────────────────
  async getSupportFaqs() {
    return this.request<any[]>('/support/faqs');
  }

  async getOrCreateSupportConversation(data?: {
    conversationId?: string;
    guestName?: string;
    guestEmail?: string;
  }) {
    return this.request<any>('/support/conversations', {
      method: 'POST',
      body: JSON.stringify(data || {}),
    });
  }

  async getSupportConversation(id: string) {
    return this.request<any>(`/support/conversations/${id}`);
  }

  async sendSupportMessage(
    conversationId: string,
    data: { message: string; attachmentUrl?: string; attachmentName?: string }
  ) {
    return this.request<any>(`/support/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async escalateSupportConversation(conversationId: string) {
    return this.request<any>(`/support/conversations/${conversationId}/escalate`, {
      method: 'POST',
    });
  }

  // ─── Misc & New Round 8 Admin / Member Endpoints ─────────────────────────
  async getCommunityButtons() {
    return this.request<any[]>('/community-buttons');
  }

  async getPublicReferralRates() {
    return this.request<{
      commissionRates: Record<string, number>;
      minRatePercent: number;
      maxRatePercent: number;
      ranks: any[];
    }>('/referral-rates');
  }

  async adminDeleteUser(userId: string) {
    return this.request<any>(`/admin/users/${userId}`, { method: 'DELETE' });
  }

  async adminChangeUserPassword(userId: string, newPassword: string) {
    return this.request<any>(`/admin/users/${userId}/password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
  }

  async adminUpdatePackageRewardMatrix(matrix: Record<string, Record<string, number>>) {
    return this.request<any>('/admin/packages/reward-matrix', {
      method: 'PUT',
      body: JSON.stringify({ matrix }),
    });
  }

  async adminSettlePackageDailyBonuses() {
    return this.request<any>('/admin/packages/settle-daily-bonuses', { method: 'POST' });
  }

  async getAdminPaymentMethodLogs() {
    return this.request<any[]>('/admin/payment-methods/logs');
  }

  async getNewUserAutoCredit() {
    return this.request<{ enabled: boolean; amountUSD: number; walletType?: 'CREDIT' | 'BONUS' }>('/admin/settings/new-user-auto-credit');
  }

  async updateNewUserAutoCredit(data: { enabled: boolean; amountUSD: number; walletType?: 'CREDIT' | 'BONUS' }) {
    return this.request<{ enabled: boolean; amountUSD: number; walletType?: 'CREDIT' | 'BONUS' }>('/admin/settings/new-user-auto-credit', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getChatRetentionSettings() {
    return this.request<{ memberRetentionHours: number; adminRetentionDays: number }>('/admin/settings/chat-retention');
  }

  async updateChatRetentionSettings(data: { memberRetentionHours: number; adminRetentionDays: number }) {
    return this.request<{ memberRetentionHours: number; adminRetentionDays: number }>('/admin/settings/chat-retention', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async getAdminCommunityButtons() {
    return this.request<any[]>('/admin/settings/community-buttons');
  }

  async updateAdminCommunityButtons(buttons: any[]) {
    return this.request<any[]>('/admin/settings/community-buttons', {
      method: 'PUT',
      body: JSON.stringify({ buttons }),
    });
  }

  async getBotKnowledge() {
    return this.request<any[]>('/admin/support/bot-knowledge');
  }

  async createBotKnowledge(data: { title: string; keywords: string; answer: string; isActive?: boolean }) {
    return this.request<any>('/admin/support/bot-knowledge', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateBotKnowledge(id: string, data: Partial<{ title: string; keywords: string; answer: string; isActive: boolean }>) {
    return this.request<any>(`/admin/support/bot-knowledge/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async deleteBotKnowledge(id: string) {
    return this.request<any>(`/admin/support/bot-knowledge/${id}`, { method: 'DELETE' });
  }

  async getCustomerQuestions(search?: string) {
    const qs = search ? `?search=${encodeURIComponent(search)}` : '';
    return this.request<any[]>(`/admin/support/customer-questions${qs}`);
  }

  async triggerDailyBonusBatch() {
    return this.request<any>('/admin/bonuses/daily-batch', {
      method: 'POST',
    });
  }

  // ─── Auto $$ Collector & Reward Decay / Referral Recovery Tasks ──────────
  async getMyAutoCollectorStatus() {
    return this.request<{
      globalEnabled: boolean;
      userEnabled: boolean;
      lastCollectedCycle: string | null;
      enabledAt: string | null;
    }>('/videos/auto-collector/status');
  }

  async setMyAutoCollector(enabled: boolean) {
    return this.request<any>('/videos/auto-collector', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    });
  }

  async getMyRewardTaskStatus() {
    return this.request<any>('/videos/reward-task-status');
  }

  async adminGetAutoCollectorConfig() {
    return this.request<{ enabled: boolean }>('/admin/auto-collector');
  }

  async adminUpdateAutoCollectorConfig(enabled: boolean) {
    return this.request<{ enabled: boolean }>('/admin/auto-collector', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    });
  }

  async adminGetRewardDecayRules() {
    return this.request<any[]>('/admin/reward-decay-rules');
  }

  async adminSaveRewardDecayRules(rules: any[]) {
    return this.request<any[]>('/admin/reward-decay-rules', {
      method: 'PUT',
      body: JSON.stringify({ rules }),
    });
  }

  async adminDeleteScreenshot(type: 'deposit' | 'withdrawal' | 'support_message' | 'direct_message', id: string) {
    return this.request<any>('/admin/screenshots', {
      method: 'DELETE',
      body: JSON.stringify({ type, id }),
    });
  }

  async adminOpenDirectChat(userId: string) {
    return this.request<any>(`/admin/support/users/${userId}/open-chat`, {
      method: 'POST',
    });
  }

  async replyToDirectMessage(messageId: string, message: string) {
    return this.request<any>(`/messages/${messageId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
  }

  async getMyDowngradeTaskStatus() {
    return this.request<any>('/videos/downgrade-task-status');
  }

  async claimReferralMilestone(rankKey: string) {
    return this.request<any>(`/referrals/milestones/${encodeURIComponent(rankKey)}/claim`, {
      method: 'POST',
    });
  }

  async getPromoPopups() {
    return this.request<any[]>('/promo-popups');
  }

  async adminGetPromoPopups() {
    return this.request<any[]>('/admin/promo-popups');
  }

  async adminSavePromoPopups(items: any[]) {
    return this.request<any[]>('/admin/promo-popups', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    });
  }

  async getWithdrawChannels() {
    return this.request<any[]>('/withdraw-channels');
  }

  async adminGetWithdrawChannels() {
    return this.request<any[]>('/admin/withdraw-channels');
  }

  async adminSaveWithdrawChannels(channels: any[]) {
    return this.request<any[]>('/admin/withdraw-channels', {
      method: 'PUT',
      body: JSON.stringify({ channels }),
    });
  }

  async adminBulkDeleteScreenshots(payload: {
    scope: 'ALL' | 'USER';
    userId?: string;
    target?: 'BOTH' | 'DEPOSIT' | 'WITHDRAWAL';
  }) {
    return this.request<any>('/admin/screenshots/bulk-delete', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async adminDeleteDepositHistory(userId?: string) {
    return this.request<any>('/admin/deposits/history', {
      method: 'DELETE',
      body: JSON.stringify(userId ? { userId } : {}),
    });
  }

  async getDirectMessageRingingConfig() {
    return this.request<{ enabled: boolean }>('/messages/ringing-config');
  }

  async adminGetDirectMessageRinging() {
    return this.request<{ enabled: boolean }>('/admin/direct-message-ringing');
  }

  async adminUpdateDirectMessageRinging(enabled: boolean) {
    return this.request<{ enabled: boolean }>('/admin/direct-message-ringing', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    });
  }

  async getPushVapidPublicKey() {
    return this.request<{ publicKey: string }>('/push/vapid-public-key');
  }

  async subscribePush(subscription: any, isInstalledApp: boolean) {
    return this.request<any>('/push/subscribe', {
      method: 'POST',
      body: JSON.stringify({ subscription, isInstalledApp }),
    });
  }

  async unsubscribePush(endpoint?: string) {
    return this.request<any>('/push/unsubscribe', {
      method: 'POST',
      body: JSON.stringify({ endpoint }),
    });
  }

  async adminBroadcastDirectMessage(data: {
    subject?: string;
    message: string;
    attachmentUrl?: string;
    attachmentName?: string;
  }) {
    return this.request<{ sentCount: number }>('/admin/messages/broadcast', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async adminGetAdminPermissions(adminId: string) {
    return this.request<Record<string, boolean>>(`/admin/admins/${adminId}/permissions`);
  }

  async adminUpdateAdminPermissions(adminId: string, permissions: Record<string, boolean>) {
    return this.request<Record<string, boolean>>(`/admin/admins/${adminId}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ permissions }),
    });
  }

  async sendTestPush() {
    return this.request<{ sent: number; removed: number }>('/push/test', {
      method: 'POST',
    });
  }
}

export const api = new ApiClient();
export default api;
