import React, { useState, useEffect, useRef } from 'react';
import api from '../services/api.js';
import { useAuth } from '../context/AuthContext.js';
import { Video } from '../types/index.js';
import { useToast } from '../components/ToastProvider.js';
import { formatDurationMMSS, formatUSD } from '../utils/formatters.js';
import {
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  Sparkles,
  Lock,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Play,
  Wallet,
} from 'lucide-react';
import { getYouTubeEmbedUrl } from '../utils/youtube.js';

interface VideoPlayerProps {
  videoId: string;
  navigate: (route: string, state?: any) => void;
}

export const VideoPlayerPage: React.FC<VideoPlayerProps> = ({ videoId, navigate }) => {
  const { user, wallet, refreshWallet } = useAuth();
  const { showToast } = useToast();

  const [video, setVideo] = useState<Video | null>(null);
  const [actualDuration, setActualDuration] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [videoBuffering, setVideoBuffering] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [watchSeconds, setWatchSeconds] = useState(0);
  const [isCompleted, setIsCompleted] = useState(false);
  const [hasClaimed, setHasClaimed] = useState(false);
  const [alreadyClaimedBeforeWatch, setAlreadyClaimedBeforeWatch] = useState(false);
  const [creditedThisSession, setCreditedThisSession] = useState(false);
  const [instantVideoBalanceCents, setInstantVideoBalanceCents] = useState<number | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [claimSuccessMsg, setClaimSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [needsUserStart, setNeedsUserStart] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [ytEndedEarly, setYtEndedEarly] = useState(false);
  const [ytIntroCovering, setYtIntroCovering] = useState(true);

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const claimLockRef = useRef(false);
  const maxWatchedRef = useRef(0);
  const startedSessionForRef = useRef<string | null>(null);
  const autoPlayedVideoRef = useRef<string | null>(null);

  const targetDuration = Math.max(1, actualDuration || video?.durationSeconds || 30);
  const progressPct = Math.min(100, Math.round((watchSeconds / targetDuration) * 100));

  useEffect(() => {
    const fetchVideo = async () => {
      try {
        const res = await api.getVideo(videoId);
        if (res.success && res.data) {
          setVideo(res.data);
          const already = Boolean(res.data.hasClaimedReward);
          setHasClaimed(already);
          setAlreadyClaimedBeforeWatch(already);
        } else {
          setErrorMsg(res.error?.message || 'Unable to load this ad.');
        }
      } catch {
        setErrorMsg('Network error loading video campaign.');
      } finally {
        setLoading(false);
      }
    };
    fetchVideo();
  }, [videoId]);

  // Start playback session ONCE per video mount (never reset by background refreshUser() polling!)
  useEffect(() => {
    if (!video?.id || !user?.id || !video.hasAccess) return;
    if (startedSessionForRef.current === video.id) return;
    startedSessionForRef.current = video.id;

    const initSession = async () => {
      try {
        const res = await api.startVideoSession(video.id);
        if (res.success && res.data) {
          setSessionToken(res.data.sessionToken);
          setIsPlaying(true);
        } else {
          startedSessionForRef.current = null;
          setErrorMsg(res.error?.message || 'Access restricted. Upgrade your plan to watch.');
        }
      } catch {
        startedSessionForRef.current = null;
        setErrorMsg('Unable to start verified playback session.');
      }
    };
    initSession();
  }, [video?.id, user?.id, video?.hasAccess]);

  // Block pause/seek shortcuts during verified playback
  useEffect(() => {
    const blockKeys = (e: KeyboardEvent) => {
      const blocked = [' ', 'k', 'K', 'ArrowLeft', 'ArrowRight', 'j', 'J', 'l', 'L', 'MediaPlayPause'];
      if (blocked.includes(e.key)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockKeys, true);
    return () => window.removeEventListener('keydown', blockKeys, true);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !video?.id || !video.hasAccess) return;
    if (autoPlayedVideoRef.current === video.id) return;
    autoPlayedVideoRef.current = video.id;
    el.muted = isMuted;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        el.muted = true;
        setIsMuted(true);
        el.play().catch(() => {
          setNeedsUserStart(true);
          setVideoBuffering(false);
          setIsPlaying(false);
        });
      });
    }
  }, [video?.id, video?.hasAccess]);

  const triggerAutomaticReward = async (finalSec?: number) => {
    if (claimLockRef.current || !sessionToken || hasClaimed || claiming) return;
    claimLockRef.current = true;
    setClaiming(true);
    setErrorMsg(null);
    try {
      const secToReport = Math.max(finalSec ?? watchSeconds, targetDuration);
      await api
        .sendVideoHeartbeat(videoId, sessionToken, secToReport, actualDuration ?? undefined)
        .catch(() => {});

      const res = await api.claimVideoReward(videoId, sessionToken);
      if (res.success) {
        const creditedCents = res.data?.amountCents ?? video?.rewardAmountCents ?? 0;
        const rewardFormatted = formatUSD(creditedCents);
        // Round 7 Part 10: Update displayed Video Ad Rewards balance immediately so it NEVER flashes $0.00!
        const updatedCents = (wallet?.USD?.videoRewardsCents ?? 0) + creditedCents;
        setInstantVideoBalanceCents(updatedCents);
        setHasClaimed(true);
        setCreditedThisSession(true);
        setClaimSuccessMsg(
          `${rewardFormatted} has been automatically credited to your Video Ad Rewards.`
        );
        showToast(`+${rewardFormatted} credited to Video Ad Rewards!`, 'success');
        await refreshWallet();
      } else {
        const errCode = res.error?.code || '';
        const errMessage = res.error?.message || '';
        if (errCode === 'ALREADY_CLAIMED' || errMessage.toLowerCase().includes('already claimed')) {
          setHasClaimed(true);
          setAlreadyClaimedBeforeWatch(true);
          setClaimSuccessMsg(null);
        } else {
          setErrorMsg(errMessage || 'Reward verification is still processing.');
        }
      }
    } catch {
      setErrorMsg('Network issue verifying reward. Please refresh your wallet.');
    } finally {
      setClaiming(false);
    }
  };

  // Part 6: Send periodic heartbeats for verification, NEVER credit early!
  // For HTML5 <video>, playback progress comes strictly from <video> timeupdate and reward credits ONLY on onEnded.
  // For YouTube embeds, 1-second timer runs until watchSeconds reaches full targetDuration.
  const isYouTubeEmbed = Boolean(getYouTubeEmbedUrl(video?.videoUrl));

  useEffect(() => {
    if (!sessionToken || !isPlaying || isCompleted) return;
    const interval = setInterval(() => {
      if (isYouTubeEmbed) {
        setWatchSeconds((prev) => {
          const nextSec = prev + 1;
          maxWatchedRef.current = Math.max(maxWatchedRef.current, nextSec);
          if (nextSec % 5 === 0) {
            api
              .sendVideoHeartbeat(videoId, sessionToken, nextSec, actualDuration ?? undefined)
              .catch(() => {});
          }
          if (nextSec >= targetDuration) setIsCompleted(true);
          return nextSec;
        });
      } else {
        // HTML5 <video>: report actual playback position every 5s without forcing early completion
        const currentPos = Math.floor(videoRef.current?.currentTime ?? maxWatchedRef.current);
        if (currentPos > 0 && currentPos % 5 === 0) {
          api
            .sendVideoHeartbeat(videoId, sessionToken, currentPos, actualDuration ?? undefined)
            .catch(() => {});
        }
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [sessionToken, isPlaying, videoId, isCompleted, targetDuration, actualDuration, isYouTubeEmbed]);

  useEffect(() => {
    if (isCompleted && !hasClaimed && !claimLockRef.current && sessionToken && video?.rewardEligible) {
      triggerAutomaticReward(Math.max(watchSeconds, targetDuration));
    }
  }, [isCompleted, hasClaimed, sessionToken, video]);

  // Listen for YouTube iframe player state changes so YouTube's end-screen / logo NEVER flashes when a video ends
  useEffect(() => {
    const handleYtMessage = (event: MessageEvent) => {
      if (typeof event.origin !== 'string' || !event.origin.includes('youtube')) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data || typeof data !== 'object') return;
        const playerState =
          data.event === 'onStateChange'
            ? data.info
            : data.event === 'infoDelivery' && data.info && typeof data.info.playerState === 'number'
            ? data.info.playerState
            : null;
        if (playerState === 1) {
          setVideoBuffering(false);
          setYtIntroCovering(false);
          setYtEndedEarly(false);
        } else if (playerState === 0) {
          setYtEndedEarly(true);
          setWatchSeconds((prev) => Math.max(prev, targetDuration));
          setIsCompleted(true);
        }
      } catch {
        // ignore non-JSON postMessages
      }
    };
    window.addEventListener('message', handleYtMessage);
    return () => window.removeEventListener('message', handleYtMessage);
  }, [targetDuration]);

  // Safety fallback: clear YouTube intro loading cover shortly after video mounts
  useEffect(() => {
    if (!video?.id) return;
    setYtEndedEarly(false);
    setYtIntroCovering(true);
    const fallback = setTimeout(() => {
      setVideoBuffering(false);
      setYtIntroCovering(false);
    }, 1800);
    return () => clearTimeout(fallback);
  }, [video?.id]);

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (videoRef.current) videoRef.current.muted = nextMuted;
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: nextMuted ? 'mute' : 'unMute', args: '' }),
        '*'
      );
    }
  };

  const toggleFullscreen = () => {
    const container = playerContainerRef.current;
    if (!container) return;
    if (!document.fullscreenElement) container.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  };

  const handleManualStartIfBlocked = () => {
    setNeedsUserStart(false);
    setIsPlaying(true);
    if (videoRef.current) {
      videoRef.current.muted = false;
      setIsMuted(false);
      videoRef.current.play().catch(() => {});
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-10 w-44 rounded-xl skeleton-shimmer" />
        <div className="aspect-video w-full rounded-2xl skeleton-shimmer" />
      </div>
    );
  }

  if ((errorMsg && !video) || (video && !video.hasAccess)) {
    return (
      <div className="max-w-xl mx-auto card-white p-8 text-center space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-slate-900">
            {video ? `Requires ${video.minPackageTier} Plan` : 'Campaign Unavailable'}
          </h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {errorMsg || 'Upgrade to an eligible USD plan to watch this campaign and earn automatic rewards.'}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button type="button" onClick={() => navigate('videos')} className="btn-secondary">
            Back to Ads
          </button>
          <button
            type="button"
            onClick={() => navigate('packages', { autoSelectTier: video?.minPackageTier })}
            className="btn-primary"
          >
            Unlock {video?.minPackageTier || 'Plan'}
          </button>
        </div>
      </div>
    );
  }

  const baseYtUrl = getYouTubeEmbedUrl(video?.videoUrl);
  const restrictedYtUrl = baseYtUrl || null;

  const rewardFormatted = formatUSD(video?.rewardAmountCents ?? 0);
  const effectiveVideoCents = Math.max(
    wallet?.USD?.videoRewardsCents ?? 0,
    instantVideoBalanceCents ?? 0
  );
  const videoWalletFormatted = formatUSD(effectiveVideoCents);

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate('videos')}
          className="btn-secondary !h-9"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Ads</span>
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
          <ShieldCheck className="w-4 h-4" />
          Verified full-watch playback
        </span>
      </div>

      {/* Main Split: Player + Dedicated Reward Status Panel (eliminates empty space below) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Player Container */}
        <div className="lg:col-span-8 space-y-4">
          <div
            ref={playerContainerRef}
            className="rounded-2xl bg-slate-950 border border-slate-800 overflow-hidden shadow-lg relative select-none"
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="relative aspect-video bg-slate-950 overflow-hidden">
              {/* Branded Loading Cover (Hides YouTube initial title/channel flash AND HTML5 buffering) */}
              {(videoBuffering || (restrictedYtUrl && ytIntroCovering && !isCompleted)) && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950">
                  {video?.thumbnailUrl && (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="absolute inset-0 w-full h-full object-cover opacity-30 blur-[2px] scale-105"
                    />
                  )}
                  <div className="relative z-10 flex flex-col items-center gap-2.5 bg-slate-950/80 px-5 py-3.5 rounded-xl border border-white/10 backdrop-blur-sm">
                    <div className="w-6 h-6 border-2 border-orange-400 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-semibold text-white">Preparing campaign stream…</span>
                  </div>
                </div>
              )}

              {restrictedYtUrl ? (
                <>
                  {/* Overscan wrapper (-115px top & +230px height inside overflow-hidden) clips 100% of YouTube's top title/channel header & bottom YouTube watermark/More Videos/Share/Watch Later chrome on both mobile and desktop while keeping 16:9 video centered with zero crop. Unmounts cleanly when completed so YouTube end-screen NEVER appears! */}
                  {!isCompleted && !ytEndedEarly && (
                    <iframe
                      ref={iframeRef}
                      src={restrictedYtUrl}
                      title={video?.title || 'U-Ads Video Player'}
                      className="absolute left-0 w-full border-0 pointer-events-none"
                      style={{ top: '-115px', height: 'calc(100% + 230px)' }}
                      onLoad={() => {
                        setVideoBuffering(false);
                        // Register for YouTube IFrame API state events (onStateChange)
                        try {
                          iframeRef.current?.contentWindow?.postMessage(
                            JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
                            '*'
                          );
                        } catch {}
                        setTimeout(() => setYtIntroCovering(false), 900);
                      }}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    />
                  )}
                  <div className="absolute inset-0 z-10 bg-transparent cursor-not-allowed" />
                </>
              ) : (
                <video
                  ref={videoRef}
                  src={video?.videoUrl}
                  poster={video?.thumbnailUrl}
                  autoPlay
                  playsInline
                  disablePictureInPicture
                  controlsList="nodownload noplaybackrate nofullscreen"
                  onLoadedData={() => setVideoBuffering(false)}
                  onCanPlay={() => setVideoBuffering(false)}
                  onLoadedMetadata={(e) => {
                    const dur = Math.floor(e.currentTarget.duration);
                    if (dur > 0 && Number.isFinite(dur)) setActualDuration(dur);
                  }}
                  onTimeUpdate={(e) => {
                    const current = Math.floor(e.currentTarget.currentTime);
                    if (current > maxWatchedRef.current) {
                      maxWatchedRef.current = current;
                      setWatchSeconds(current);
                    }
                  }}
                  onPlay={() => {
                    setIsPlaying(true);
                    setNeedsUserStart(false);
                    setVideoBuffering(false);
                  }}
                  onPause={(e) => {
                    if (!e.currentTarget.ended && !isCompleted) {
                      e.currentTarget.play().catch(() => {});
                    }
                  }}
                  onRateChange={(e) => {
                    if (e.currentTarget.playbackRate !== 1) e.currentTarget.playbackRate = 1;
                  }}
                  onSeeking={() => {
                    if (videoRef.current && videoRef.current.currentTime > maxWatchedRef.current + 1) {
                      videoRef.current.currentTime = maxWatchedRef.current;
                    }
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                    setWatchSeconds(targetDuration);
                    maxWatchedRef.current = targetDuration;
                    setIsCompleted(true);
                    if (!hasClaimed && !claimLockRef.current) {
                      triggerAutomaticReward(targetDuration);
                    }
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                  className="w-full h-full object-contain pointer-events-none"
                />
              )}

              {/* Center Play Overlay when browser blocks autoplay */}
              {needsUserStart && !isCompleted && (
                <div className="absolute inset-0 z-20 bg-slate-950/75 backdrop-blur-[2px] flex flex-col items-center justify-center gap-3 p-4 text-center">
                  <button
                    type="button"
                    onClick={handleManualStartIfBlocked}
                    className="w-16 h-16 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center shadow-xl transition-transform hover:scale-105 cursor-pointer"
                    aria-label="Start campaign playback"
                  >
                    <Play className="w-7 h-7 fill-current ml-0.5" />
                  </button>
                  <div className="text-sm font-bold text-white">Click to start verified playback</div>
                  <div className="text-xs text-slate-300">
                    Plays continuously to the end for automatic reward credit
                  </div>
                </div>
              )}

              {/* Branded U-ADS Completion Screen — completely replaces YouTube's end-screen, title, Share/Watch Later & YouTube logo! */}
              {(isCompleted || ytEndedEarly) && (
                <div className="absolute inset-0 z-30 bg-slate-950 flex flex-col items-center justify-center gap-3 p-5 text-center">
                  {video?.thumbnailUrl && (
                    <img
                      src={video.thumbnailUrl}
                      alt={video.title}
                      className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm scale-105 pointer-events-none"
                    />
                  )}
                  <div className="relative z-10 flex flex-col items-center gap-2.5 max-w-xs">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-400 flex items-center justify-center shadow-lg">
                      <CheckCircle2 className="w-7 h-7" />
                    </div>
                    <div className="text-sm sm:text-base font-extrabold text-white leading-tight">
                      {creditedThisSession
                        ? `Reward Credited (+${rewardFormatted})`
                        : claiming
                        ? 'Verifying Watch Completion…'
                        : alreadyClaimedBeforeWatch
                        ? 'Ad Completed'
                        : 'Ad Playback Completed'}
                    </div>
                    <div className="text-[11px] text-slate-300 line-clamp-2">
                      {video?.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('videos')}
                      className="mt-1 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-500 text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
                    >
                      Back to Ads
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Clear Visible Progress Bar */}
            <div className="px-4 pt-3 pb-2 bg-slate-900 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300 tabular-nums">
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-emerald-400" />
                  {formatDurationMMSS(Math.min(watchSeconds, targetDuration))} / {formatDurationMMSS(targetDuration)}
                </span>
                <span>{progressPct}% watched</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {/* Controls Bar (Sound + Fullscreen) */}
            <div className="px-4 py-3 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-3 text-xs text-white">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isMuted ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>{isMuted ? 'Unmute' : 'Mute'}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-4 h-4 text-emerald-400" />
                  ) : (
                    <Maximize2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>{isFullscreen ? 'Exit' : 'Fullscreen'}</span>
                </button>
              </div>
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                Seeking is locked during verification
              </span>
            </div>
          </div>

          {/* Campaign Details (Retest Item #6: Category pill removed completely) */}
          <div className="card-white p-5 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                {video?.minPackageTier} Plan
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 tabular-nums">
                Duration: {formatDurationMMSS(targetDuration)}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-slate-900">{video?.title}</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{video?.description}</p>
          </div>
        </div>

        {/* Dedicated Reward Panel (Part 4 #5 & #6: Never shows fake credit on replay, accurate first-watch wording) */}
        <div className="lg:col-span-4 space-y-4">
          <div
            className={`card-white p-5 space-y-4 transition-all duration-300 ${
              creditedThisSession
                ? 'border-emerald-300 bg-emerald-50/40'
                : alreadyClaimedBeforeWatch
                ? 'border-slate-300 bg-slate-50'
                : 'border-orange-200'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  creditedThisSession
                    ? 'bg-emerald-600 text-white'
                    : alreadyClaimedBeforeWatch
                    ? 'bg-slate-200 text-slate-600'
                    : 'bg-orange-50 text-orange-600 border border-orange-200'
                }`}
              >
                {creditedThisSession ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : alreadyClaimedBeforeWatch ? (
                  <Clock className="w-5 h-5" />
                ) : (
                  <Sparkles className="w-5 h-5" />
                )}
              </div>
              <div>
                <div
                  className={`text-xs font-bold uppercase tracking-wider ${
                    creditedThisSession
                      ? 'text-emerald-700'
                      : alreadyClaimedBeforeWatch
                      ? 'text-slate-600'
                      : 'text-orange-700'
                  }`}
                >
                  {creditedThisSession
                    ? 'Reward Credited!'
                    : alreadyClaimedBeforeWatch
                    ? 'Already Claimed This Cycle'
                    : 'Watch Ads & Earn'}
                </div>
                <div className="text-xl font-extrabold text-slate-900 tabular-nums">
                  {alreadyClaimedBeforeWatch ? '$0.00 (Claimed)' : `+${rewardFormatted} USD`}
                </div>
              </div>
            </div>

            {creditedThisSession ? (
              <div className="space-y-3">
                <p className="text-xs text-emerald-900 leading-relaxed font-medium">
                  {claimSuccessMsg || `${rewardFormatted} has been credited to your Video Ad Rewards.`}
                </p>
                <div className="p-3.5 rounded-xl bg-white border border-emerald-200 flex items-center justify-between text-xs">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5 text-emerald-600" />
                    Video Ad Rewards
                  </span>
                  <span className="font-extrabold text-slate-900 tabular-nums">
                    {videoWalletFormatted}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('videos')}
                  className="btn-primary w-full"
                >
                  Back to Ads
                </button>
              </div>
            ) : alreadyClaimedBeforeWatch ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  You already claimed the reward for this ad in the current 24-hour cycle (8:00 PM – 7:59:59 PM). No additional reward is credited on replay. Come back after 8:00 PM for the next cycle!
                </p>
                <button
                  type="button"
                  onClick={() => navigate('videos')}
                  className="btn-secondary w-full"
                >
                  Back to Ads
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Watch to the end — <strong className="text-slate-900">{rewardFormatted}</strong> is credited automatically to your Video Ad Rewards as soon as playback finishes.
                </p>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-slate-500">
                      {claiming ? 'Verifying completion…' : 'Verification progress'}
                    </span>
                    <span className="text-orange-700 tabular-nums">{progressPct}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-orange-500 transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
