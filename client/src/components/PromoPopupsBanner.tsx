import React, { useEffect, useState } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { X, ArrowRight } from 'lucide-react';

interface PromoPopupItem {
  id: string;
  title?: string;
  imageUrl: string;
  buttonText?: string;
  targetPage: 'NONE' | 'DEPOSIT' | 'PACKAGES';
  enabled: boolean;
}

interface PromoPopupsBannerProps {
  navigate: (route: string) => void;
}

/**
 * Item #9: Promotional Popups (Up to 3 image popups configured by Super Admin)
 * - Shown on the TOP side of the dashboard strictly ONCE per login/signup session.
 * - Never repeats during the same login session once dismissed via X or button click.
 */
export const PromoPopupsBanner: React.FC<PromoPopupsBannerProps> = ({ navigate }) => {
  const { user } = useAuth();
  const [popups, setPopups] = useState<PromoPopupItem[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [visible, setVisible] = useState(false);

  const sessionKey = user?.id ? `uads_promo_shown_${user.id}` : 'uads_promo_shown_guest';

  useEffect(() => {
    if (!user?.id) return;
    try {
      if (sessionStorage.getItem(sessionKey) === '1') {
        return; // Strictly never show again in this login session!
      }
    } catch {}

    let mounted = true;
    api
      .getPromoPopups()
      .then((res) => {
        if (!mounted) return;
        const list = res.success && Array.isArray(res.data) ? res.data.filter((p: any) => p?.enabled !== false && p?.imageUrl) : [];
        if (list.length > 0) {
          setPopups(list.slice(0, 3));
          setCurrentIdx(0);
          setVisible(true);
          try {
            sessionStorage.setItem(sessionKey, '1');
          } catch {}
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [user?.id]);

  if (!visible || popups.length === 0) return null;

  const current = popups[currentIdx];
  if (!current) return null;

  const handleClose = () => {
    if (currentIdx + 1 < popups.length) {
      setCurrentIdx((i) => i + 1);
    } else {
      setVisible(false);
    }
  };

  const handleCtaClick = () => {
    const target = current.targetPage;
    setVisible(false);
    if (target === 'DEPOSIT') navigate('deposit');
    else if (target === 'PACKAGES') navigate('packages');
  };

  const ctaLabel =
    current.buttonText?.trim() ||
    (current.targetPage === 'DEPOSIT'
      ? 'Go to Deposit'
      : current.targetPage === 'PACKAGES'
      ? 'View Packages'
      : '');

  return (
    <div className="fixed inset-x-0 top-16 sm:top-20 z-50 flex justify-center px-3 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl bg-white border-2 border-orange-300 shadow-2xl overflow-hidden animate-modal-in">
        <div className="relative">
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close promotional popup"
            className="absolute top-2.5 right-2.5 z-10 w-8 h-8 rounded-full bg-slate-900/80 hover:bg-slate-900 text-white flex items-center justify-center shadow-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
          {popups.length > 1 && (
            <span className="absolute top-2.5 left-2.5 z-10 px-2.5 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-bold">
              {currentIdx + 1} / {popups.length}
            </span>
          )}
          <img
            src={current.imageUrl}
            alt={current.title || 'U-Ads Promotion'}
            className="w-full max-h-72 object-cover bg-slate-100"
          />
        </div>

        {(current.title || (current.targetPage !== 'NONE' && ctaLabel)) && (
          <div className="p-3.5 space-y-2.5 bg-white">
            {current.title && (
              <h3 className="text-sm font-extrabold text-slate-900 text-center">{current.title}</h3>
            )}
            {current.targetPage !== 'NONE' && ctaLabel && (
              <button
                type="button"
                onClick={handleCtaClick}
                className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-amber-600 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span>{ctaLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
